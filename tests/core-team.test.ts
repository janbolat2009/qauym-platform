import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '@/server/db/client';
import type { Actor } from '@/server/authz';
import { coreSeries, ensureSeriesOccurrences, everyWeekday, saveCoreSeries, stopCoreSeries } from '@/server/domain/meeting-series';
import { calendarItems, cancelEvent, createEvent, getEvent, rescheduleEvent, setMeetingUrl } from '@/server/domain/events';
import { searchInternal } from '@/server/domain/search';
import { eventAudience } from '@/server/platform';
import { addDays, formatTime, kzDayKey, kzWeekday, toKzLocalInput } from '@/lib/time';
import { TEST_PERSONAS } from './fixtures/seed';
import { actor, expectCode, newUser, seededDb } from './helpers';

const DAY = 86_400_000;
const MEET = 'https://meet.google.com/abc-defg-hij';
const base = { title: 'Созвон core team', weekday: 6, time: '20:00', durationMin: 60 };
let db: Database;
let ceo: Actor, chief: Actor, admin: Actor, mediaHead: Actor, eventsMember: Actor, participant: Actor;

beforeAll(async () => {
  db = await seededDb();
  ceo = await actor(db, TEST_PERSONAS.ceo);
  chief = await actor(db, TEST_PERSONAS.chiefOfStaff);
  admin = await actor(db, TEST_PERSONAS.platformAdmin);
  mediaHead = await actor(db, TEST_PERSONAS.mediaHead);
  eventsMember = await actor(db, TEST_PERSONAS.eventsMember);
  participant = await actor(db, TEST_PERSONAS.participant);
});
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  // Each test starts without a schedule; notifications of earlier tests belong to other series.
  await db.query('update meeting_series set ended_at=now() where ended_at is null');
});

const save = (input: Record<string, unknown> = {}, who = ceo) => db.tx(q => saveCoreSeries(q, who, { ...base, ...input }));
const upcoming = (seriesId: string) => db.query(
  `select * from events where series_id=$1 and status='scheduled' and starts_at > now() order by starts_at`, [seriesId]);
const notices = async (u: Actor, seriesId: string) => (await db.query(
  `select n.kind from notifications n join events e on n.link = '/app/calendar/' || e.id
    where n.user_id=$1 and e.series_id=$2 order by n.created_at`, [u.id, seriesId])).map(n => n.kind);

describe('weekly core team meeting', () => {
  it('keeps the next two Saturdays at 20:00 in the calendar with all reminders', async () => {
    const { id } = await save();
    const events = await upcoming(id);
    expect(events).toHaveLength(2);
    for (const e of events) {
      expect(kzWeekday(kzDayKey(e.starts_at))).toBe(6);
      expect(formatTime(e.starts_at)).toBe('20:00');
      expect(new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime()).toBe(3_600_000);
      expect(e.audience).toBe('core');
    }
    expect(new Date(events[1].starts_at).getTime() - new Date(events[0].starts_at).getTime()).toBe(7 * DAY);
    const [{ n }] = await db.query(`select count(*)::int as n from scheduled_jobs where ref_id=$1 and kind='meeting_reminder' and status='pending'`, [events[1].id]);
    expect(n).toBe(3);
  });

  it('adds one meeting a week and never repeats an existing one', async () => {
    const { id } = await save();
    expect(await db.tx(q => ensureSeriesOccurrences(q))).toBe(0);
    expect(await db.tx(q => ensureSeriesOccurrences(q, new Date(Date.now() + 7 * DAY)))).toBe(1);
    expect(await upcoming(id)).toHaveLength(3);
  });

  it('tells the current core team once and nobody else', async () => {
    const formerHead = await newUser(db, 'Бывший Head', []);
    await db.query(`insert into department_memberships(department_id,user_id,role,ended_at)
      values((select id from departments where slug='tech_staff'),$1,'head',now())`, [formerHead.id]);
    const { id } = await save();
    const [event] = await upcoming(id);
    const audience = await eventAudience(db, event.id);
    expect(audience).toEqual(expect.arrayContaining([ceo.id, chief.id, mediaHead.id]));
    for (const other of [eventsMember, participant, admin, formerHead]) expect(audience).not.toContain(other.id);
    expect(await notices(mediaHead, id)).toEqual(['meeting_new']);
    expect(await notices(ceo, id)).toEqual([]); // set it up personally
    expect(await notices(participant, id)).toEqual([]);
  });

  it('is visible to the core team and administrators only', async () => {
    const { id } = await save({ meetingUrl: MEET });
    const [event] = await upcoming(id);
    const range = { from: new Date(), to: new Date(Date.now() + 15 * DAY) };
    const inCalendar = async (a: Actor) => (await calendarItems(db, a, range)).some(i => i.id === event.id);
    for (const a of [ceo, chief, mediaHead, admin]) {
      expect((await getEvent(db, a, event.id)).event.meeting_url).toBe(MEET);
      expect(await inCalendar(a)).toBe(true);
    }
    for (const a of [eventsMember, participant]) {
      await expectCode(getEvent(db, a, event.id), 'NOT_FOUND');
      expect(await inCalendar(a)).toBe(false);
      expect((await searchInternal(db, a, 'core team')).filter(h => h.href.includes(event.id))).toEqual([]);
    }
    expect((await searchInternal(db, mediaHead, 'core team')).some(h => h.href.includes(event.id))).toBe(true);
    const underRls = (a: Actor) => db.asUser(a.id, q => q.query('select id from events where id=$1', [event.id]));
    expect(await underRls(eventsMember)).toEqual([]);
    expect(await underRls(mediaHead)).toHaveLength(1);
  });

  it('can be managed only by CEO, Chief of Staff and administrators', async () => {
    for (const a of [mediaHead, eventsMember, participant]) {
      await expectCode(save({}, a), 'FORBIDDEN');
      await expectCode(coreSeries(db, a), 'FORBIDDEN');
    }
    const { id } = await save({}, chief);
    const [event] = await upcoming(id);
    await expectCode(db.tx(q => cancelEvent(q, eventsMember, event.id, 'Нет')), 'FORBIDDEN');
    await expectCode(db.tx(q => setMeetingUrl(q, eventsMember, event.id, MEET)), 'FORBIDDEN');
    await expectCode(db.tx(q => rescheduleEvent(q, mediaHead, event.id, toKzLocalInput(new Date(Date.now() + DAY)), 60)), 'FORBIDDEN');
    await expectCode(db.tx(q => stopCoreSeries(q, mediaHead)), 'FORBIDDEN');
    await expectCode(db.tx(q => createEvent(q, eventsMember, {
      kind: 'general', title: 'Подделка', audience: 'core', startLocal: toKzLocalInput(new Date(Date.now() + DAY)), durationMin: 60,
    })), 'FORBIDDEN');
    expect((await getEvent(db, mediaHead, event.id)).canManage).toBe(false);
    expect((await getEvent(db, admin, event.id)).canManage).toBe(true);
  });

  it('skips one week without recreating it', async () => {
    const { id } = await save();
    const [first, second] = await upcoming(id);
    await db.tx(q => cancelEvent(q, ceo, first.id, 'Праздник'));
    expect(await db.tx(q => ensureSeriesOccurrences(q))).toBe(0);
    expect((await upcoming(id)).map(e => e.id)).toEqual([second.id]);
    expect(await notices(mediaHead, id)).toContain('meeting_cancelled');
  });

  it('moves one week and keeps the rest', async () => {
    const { id } = await save({ meetingUrl: MEET });
    const [first, second] = await upcoming(id);
    const moved = await db.tx(q => rescheduleEvent(q, chief, first.id, toKzLocalInput(new Date(Date.now() + 9 * 3_600_000)), 45));
    expect(moved.audience).toBe('core');
    expect(moved.meeting_url).toBe(MEET);
    expect(await db.tx(q => ensureSeriesOccurrences(q))).toBe(0);
    expect((await upcoming(id)).map(e => e.id).sort()).toEqual([moved.id, second.id].sort());
    expect(await notices(mediaHead, id)).toContain('meeting_rescheduled');
  });

  it('replaces future meetings when the day or time changes, with one message', async () => {
    const { id } = await save();
    const before = await upcoming(id);
    const again = await save({ weekday: 5, time: '19:30' }, chief);
    expect(again.id).toBe(id);
    const after = await upcoming(id);
    expect(after).toHaveLength(2);
    expect(after.every(e => kzWeekday(kzDayKey(e.starts_at)) === 5 && formatTime(e.starts_at) === '19:30')).toBe(true);
    const old = await db.query('select status from events where id=any($1::uuid[])', [before.map(e => e.id)]);
    expect(old.map(e => e.status)).toEqual(['cancelled', 'cancelled']);
    const [{ n }] = await db.query(`select count(*)::int as n from scheduled_jobs where ref_id=any($1::uuid[]) and status='pending'`, [before.map(e => e.id)]);
    expect(n).toBe(0);
    expect(await notices(mediaHead, id)).toEqual(['meeting_new', 'meeting_rescheduled']);
    await save(); // back to Saturday: the dates are free again
    expect((await upcoming(id)).every(e => kzWeekday(kzDayKey(e.starts_at)) === 6)).toBe(true);
    expect(await upcoming(id)).toHaveLength(2);
  });

  it('updates the link and length of future meetings quietly', async () => {
    const { id } = await save();
    const ids = (await upcoming(id)).map(e => e.id);
    await save({ meetingUrl: MEET, durationMin: 90 });
    const events = await upcoming(id);
    expect(events.map(e => e.id)).toEqual(ids);
    expect(events.every(e => e.meeting_url === MEET && new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime() === 90 * 60_000)).toBe(true);
    expect(await notices(mediaHead, id)).toEqual(['meeting_new']);
  });

  it('stops the schedule and cancels what lies ahead', async () => {
    const { id } = await save();
    await db.tx(q => stopCoreSeries(q, ceo));
    expect(await upcoming(id)).toEqual([]);
    expect(await db.tx(q => ensureSeriesOccurrences(q))).toBe(0);
    expect(await notices(mediaHead, id)).toEqual(['meeting_new', 'meeting_cancelled']);
    expect((await coreSeries(db, ceo)).series).toBeNull();
    expect((await save()).id).not.toBe(id);
  });

  it('rejects impossible schedules', async () => {
    await expectCode(save({ weekday: 7 }), 'VALIDATION');
    await expectCode(save({ time: '25:00' }), 'VALIDATION');
    await expectCode(save({ meetingUrl: 'https://example.com/call' }), 'VALIDATION');
    await expectCode(save({ meetingFormat: 'offline' }), 'VALIDATION');
  });

  it('shows the schedule, the meetings and the team to managers', async () => {
    await save();
    const view = await coreSeries(db, chief);
    expect(view.series).toMatchObject({ weekday: 6, start_time: '20:00' });
    expect(view.meetings).toHaveLength(2);
    expect(view.team.map(p => p.display_name)).toEqual(expect.arrayContaining([TEST_PERSONAS.ceo, TEST_PERSONAS.mediaHead]));
    expect(everyWeekday(6)).toBe('каждую субботу');
    expect(everyWeekday(0)).toBe('каждое воскресенье');
    expect(addDays(kzDayKey(view.meetings[0].starts_at), 7)).toBe(kzDayKey(view.meetings[1].starts_at));
  });
});
