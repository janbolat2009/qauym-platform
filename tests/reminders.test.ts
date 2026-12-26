import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '@/server/db/client';
import type { Actor } from '@/server/authz';
import { cancelEvent, createEvent, meetingJoinTarget } from '@/server/domain/events';
import { cancelDepartmentEvent, createDepartmentEvent } from '@/server/domain/departments';
import { processDueJobs } from '@/server/platform';
import { processTelegramDeliveries } from '@/server/integrations/telegram/outbox';
import * as config from '@/server/integrations/telegram/config';
import * as api from '@/server/integrations/telegram/api';
import * as duels from '@/server/domain/duels';
import * as client from '@/server/db/client';
import { cronStatus, recordCronRun, runMaintenance } from '@/server/maintenance';
import { toKzLocalInput } from '@/lib/time';
import { TEST_PERSONAS } from './fixtures/seed';
import { actor, expectCode, newUser, podId, seededDb } from './helpers';

const MIN = 60_000;
const MEET = 'https://meet.google.com/abc-defg-hij';
let db: Database;
let pod: string;
let mentor: Actor;
let head: Actor;
let tg = 7000;

beforeAll(async () => {
  db = await seededDb();
  pod = await podId(db, 'SAT', 1);
  mentor = await actor(db, TEST_PERSONAS.mentor);
  head = await actor(db, TEST_PERSONAS.mediaHead);
});
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  // Every test starts with an empty queue: the fixture has its own meetings.
  await db.query("update scheduled_jobs set status='cancelled' where status in ('pending','running')");
  await db.query("update telegram_deliveries set status='cancelled' where status in ('pending','sending')");
});
afterEach(() => { vi.restoreAllMocks(); });

const inMinutes = (n: number) => new Date(Date.now() + n * MIN);
const podMeeting = (minutes: number, extra: Record<string, unknown> = {}) => db.tx(q => createEvent(q, mentor, {
  kind: 'pod_meeting', title: 'Разбор задач', podId: pod, audience: 'pod',
  startLocal: toKzLocalInput(inMinutes(minutes)), durationMin: 60, ...extra,
}));
const deptMeeting = (minutes: number) => db.tx(q => createDepartmentEvent(q, head, 'mass_media', {
  title: 'Созвон команды', startLocal: toKzLocalInput(inMinutes(minutes)), durationMin: 60,
  audience: 'department', format: 'online',
}));
const jobs = (eventId: string) => db.query(
  `select payload->>'minutesBefore' as before, status from scheduled_jobs
    where ref_id=$1 and kind='meeting_reminder' order by run_at`, [eventId]);
/** Moves the meeting so that `minutes` remain and makes one of its reminders due. */
async function due(eventId: string, offset: number, minutes: number) {
  await db.query(`update events set starts_at=$2::timestamptz, ends_at=$2::timestamptz + interval '1 hour' where id=$1`,
    [eventId, inMinutes(minutes).toISOString()]);
  await db.query(`update scheduled_jobs set run_at=now() - interval '1 second' where idempotency_key=$1`,
    [`meeting_reminder:${eventId}:${offset}`]);
  await processDueJobs(db, 50);
}
const reminders = (eventId: string, userId: string) => db.query(
  `select title from notifications where kind='meeting_reminder' and link=$1 and user_id=$2 order by created_at`,
  [`/app/calendar/${eventId}`, userId]);

async function podMember(name: string) {
  const u = await newUser(db, name);
  await db.query('insert into pod_memberships(pod_id,user_id) values($1,$2)', [pod, u.id]);
  return u;
}
async function deptMember(name: string) {
  const u = await newUser(db, name, []);
  await db.query(`insert into department_memberships(department_id,user_id,role)
    values((select id from departments where slug='mass_media'),$1,'staff')`, [u.id]);
  return u;
}
async function linkTelegram(u: Actor) {
  const id = String(++tg);
  await db.query('insert into telegram_connections(profile_id,telegram_user_id,chat_id) values($1,$2,$2)', [u.id, id]);
  return id;
}
function telegramOn() {
  vi.spyOn(config, 'telegramEnabled').mockReturnValue(true);
  return vi.spyOn(api, 'sendTelegramMessage').mockResolvedValue(undefined);
}

describe('meeting reminders', () => {
  it('schedules a day, an hour and 10 minutes ahead and skips moments that have passed', async () => {
    const far = await podMeeting(2 * 24 * 60);
    expect((await jobs(far.id)).map(j => j.before)).toEqual(['1440', '60', '10']);
    const near = await podMeeting(30);
    expect((await jobs(near.id)).map(j => j.before)).toEqual(['10']);
  });

  it('stops every reminder when the meeting is cancelled', async () => {
    const ev = await podMeeting(2 * 24 * 60);
    await db.tx(q => cancelEvent(q, mentor, ev.id, 'Болею'));
    expect((await jobs(ev.id)).map(j => j.status)).toEqual(['cancelled', 'cancelled', 'cancelled']);
  });

  it('names the time left and sends each reminder once', async () => {
    const u = await podMember('Напоминания Участник');
    const ev = await podMeeting(3 * 24 * 60);
    await due(ev.id, 1440, 24 * 60);
    await due(ev.id, 60, 60);
    await due(ev.id, 10, 10);
    await db.query(`update scheduled_jobs set status='pending' where ref_id=$1`, [ev.id]);
    await db.query(`update scheduled_jobs set run_at=now() - interval '1 second' where idempotency_key=$1`, [`meeting_reminder:${ev.id}:10`]);
    await processDueJobs(db, 50);
    expect((await reminders(ev.id, u.id)).map(n => n.title)).toEqual([
      'Завтра встреча: Разбор задач', 'Встреча через час: Разбор задач', 'Встреча через 10 мин: Разбор задач']);
  });

  it('drops a late day-ahead reminder instead of sending a wrong one', async () => {
    const u = await podMember('Поздний Участник');
    const ev = await podMeeting(3 * 24 * 60);
    await due(ev.id, 1440, 50);
    expect((await jobs(ev.id)).find(j => j.before === '1440')?.status).toBe('cancelled');
    expect(await reminders(ev.id, u.id)).toEqual([]);
  });

  it('still delivers one-hour jobs created before the update', async () => {
    const u = await podMember('Старая Встреча');
    const ev = await podMeeting(3 * 24 * 60);
    await db.query(`update events set starts_at=$2::timestamptz, ends_at=$2::timestamptz + interval '1 hour' where id=$1`, [ev.id, inMinutes(5).toISOString()]);
    await db.query(`insert into scheduled_jobs(kind,run_at,idempotency_key,ref_type,ref_id) values('meeting_reminder',now(),$1,'event',$2)`,
      [`meeting_reminder:${ev.id}`, ev.id]);
    await processDueJobs(db, 50);
    expect(await reminders(ev.id, u.id)).toHaveLength(1);
  });

  it('covers department calls: announcement, reminders and cancellation for the current team', async () => {
    const member = await deptMember('Медиа Участник');
    const left = await deptMember('Медиа Ушёл');
    const declined = await deptMember('Медиа Не пойдёт');
    const outsider = await newUser(db, 'Посторонний');
    const id = await deptMeeting(3 * 24 * 60);
    expect((await jobs(id)).map(j => j.before)).toEqual(['1440', '60', '10']);
    const kinds = async (u: Actor) => (await db.query(
      'select kind from notifications where link=$1 and user_id=$2 order by created_at', [`/app/calendar/${id}`, u.id])).map(n => n.kind);
    expect(await kinds(member)).toEqual(['meeting_new']);
    expect(await kinds(head)).toEqual([]); // the organiser knows already

    await db.query('update department_memberships set ended_at=now() where user_id=$1', [left.id]);
    await db.query(`insert into event_registrations(event_id,user_id,status) values($1,$2,'not_going')`, [id, declined.id]);
    await due(id, 60, 60);
    expect(await kinds(member)).toEqual(['meeting_new', 'meeting_reminder']);
    expect(await kinds(head)).toEqual(['meeting_reminder']);
    expect(await kinds(left)).toEqual(['meeting_new']);
    expect(await kinds(declined)).toEqual(['meeting_new']);
    expect(await kinds(outsider)).toEqual([]);

    await db.tx(q => cancelDepartmentEvent(q, head, 'mass_media', id, 'Перенесли созвон'));
    expect(await kinds(member)).toEqual(['meeting_new', 'meeting_reminder', 'meeting_cancelled']);
    expect((await jobs(id)).filter(j => j.status === 'pending')).toEqual([]);
  });
});

describe('Telegram delivery', () => {
  it('sends join and page buttons without exposing the meeting link', async () => {
    const u = await podMember('Телеграм Участник');
    const chat = await linkTelegram(u);
    const send = telegramOn();
    const withLink = await podMeeting(3 * 24 * 60, { meetingUrl: MEET });
    await db.query("update telegram_deliveries set status='cancelled' where status='pending'");
    await due(withLink.id, 60, 60);
    await processTelegramDeliveries(db);
    const call = send.mock.calls.find(c => c[0] === chat)!;
    expect(call[1]).toContain('Встреча через час');
    expect(call[2]?.map(b => b.text)).toEqual(['Подключиться', 'Открыть на сайте']);
    expect(call[2]?.[0].url).toContain(`/app/calendar/${withLink.id}/join`);
    expect(JSON.stringify(send.mock.calls)).not.toContain('meet.google.com');

    send.mockClear();
    const noLink = await podMeeting(4 * 24 * 60);
    await db.query("update telegram_deliveries set status='cancelled' where status='pending'");
    await due(noLink.id, 60, 60);
    await processTelegramDeliveries(db);
    expect(send.mock.calls.find(c => c[0] === chat)![2]?.map(b => b.text)).toEqual(['Открыть на сайте']);
  });

  async function queue(name: string, count: number) {
    const u = await podMember(name);
    await linkTelegram(u);
    const ev = await podMeeting(5 * 24 * 60);
    await db.query("update telegram_deliveries set status='cancelled' where status='pending'");
    for (let i = 0; i < count; i++) {
      await db.query(`insert into telegram_deliveries(profile_id,dedupe_key,kind,title,link,run_at)
        values($1,$2,'meeting_new','Новая встреча',$3,now() - interval '1 minute')`, [u.id, `${name}:${i}`, `/app/calendar/${ev.id}`]);
    }
    return () => db.query(`select status, count(*)::int as n, max(attempts) as attempts from telegram_deliveries
      where profile_id=$1 and dedupe_key like $2 group by status order by status`, [u.id, `${name}:%`]);
  }

  it('empties a queue longer than one batch in a single run', async () => {
    const send = telegramOn();
    const state = await queue('Очередь', 30);
    expect(await processTelegramDeliveries(db)).toBe(30);
    expect(send).toHaveBeenCalledTimes(30);
    expect(await state()).toEqual([{ status: 'sent', n: 30, attempts: 1 }]);
  });

  it('returns unsent messages to the queue when time runs out', async () => {
    const send = telegramOn();
    const state = await queue('Лимит', 5);
    const deadline = Date.now() + 60 * MIN;
    const now = vi.spyOn(Date, 'now');
    send.mockImplementation(async () => { if (send.mock.calls.length === 2) now.mockReturnValue(deadline + 1); });
    expect(await processTelegramDeliveries(db, { deadline })).toBe(2);
    now.mockRestore();
    expect(await state()).toEqual([{ status: 'pending', n: 3, attempts: 0 }, { status: 'sent', n: 2, attempts: 1 }]);
  });

  it('pauses everything after a Telegram rate limit', async () => {
    const send = telegramOn();
    const state = await queue('Пауза', 4);
    send.mockRejectedValueOnce(new api.TelegramApiError(429, 20));
    expect(await processTelegramDeliveries(db)).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect((await state()).map(s => [s.status, s.n])).toEqual([['pending', 4]]);
  });
});

describe('joining through the site', () => {
  it('gives the link only to people who can see a current meeting', async () => {
    const u = await podMember('Подключение Участник');
    const { loadActor } = await import('@/server/authz');
    const me = (await loadActor(db, u.id))!;
    const stranger = await newUser(db, 'Чужой');
    const ev = await podMeeting(2 * 24 * 60, { meetingUrl: MEET });
    const page = `/app/calendar/${ev.id}`;
    expect(await meetingJoinTarget(db, me, ev.id)).toBe(MEET);
    await expectCode(meetingJoinTarget(db, stranger, ev.id), 'NOT_FOUND');
    await db.query(`update events set starts_at=now() - interval '3 hours', ends_at=now() - interval '2 hours' where id=$1`, [ev.id]);
    expect(await meetingJoinTarget(db, me, ev.id)).toBe(page);
    const cancelled = await podMeeting(2 * 24 * 60, { meetingUrl: MEET });
    await db.tx(q => cancelEvent(q, mentor, cancelled.id, 'Отмена'));
    expect(await meetingJoinTarget(db, me, cancelled.id)).toBe(`/app/calendar/${cancelled.id}`);
  });
});

describe('minute run', () => {
  it('keeps working when one step fails and reports it', async () => {
    vi.spyOn(client, 'getDb').mockResolvedValue(db);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(duels, 'sweepMatches').mockRejectedValue(new Error('boom'));
    const u = await podMember('Сбой Участник');
    const ev = await podMeeting(3 * 24 * 60);
    await db.query(`update events set starts_at=$2::timestamptz, ends_at=$2::timestamptz + interval '1 hour' where id=$1`, [ev.id, inMinutes(10).toISOString()]);
    await db.query(`update scheduled_jobs set run_at=now() - interval '1 second' where idempotency_key=$1`, [`meeting_reminder:${ev.id}:10`]);
    const result = await runMaintenance();
    expect(result.failedSteps).toEqual(['duels']);
    expect(await reminders(ev.id, u.id)).toHaveLength(1);
  });

  it('shows whether the scheduler is alive', async () => {
    expect(await cronStatus(db)).toEqual({ lastRunAt: null, fresh: false, failedSteps: [] });
    await recordCronRun(db, ['telegram']);
    expect(await cronStatus(db)).toMatchObject({ fresh: true, failedSteps: ['telegram'] });
    await db.query("update system_heartbeats set last_run_at=now() - interval '6 minutes'");
    expect((await cronStatus(db)).fresh).toBe(false);
  });
});
