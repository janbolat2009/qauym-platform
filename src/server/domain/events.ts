import { z } from 'zod';
import type { Queryable } from '../db/client';
import { assertCan, assertCanManagePod, can, canManagePod, canViewPod, isOps, type Actor } from '../authz';
import { forbidden, invalid, notFound } from '../errors';
import { audit, cancelJobs, notify, scheduleJob } from '../platform';
import { MEETING_HOSTS, parse, safeHttpUrl, text } from '../validation';
import { formatDateTime, parseKzLocal } from '@/lib/time';

export type EventKind = 'pod_meeting' | 'webinar' | 'deadline' | 'duel' | 'general';
export const KIND_LABELS: Record<EventKind, string> = {
  pod_meeting: 'Встреча Pod',
  webinar: 'Вебинар',
  deadline: 'Дедлайн',
  duel: 'Дуэль',
  general: 'Общее событие',
};

export interface CalendarItem {
  id: string;
  kind: EventKind;
  title: string;
  startsAt: Date;
  endsAt: Date;
  status: 'scheduled' | 'cancelled';
  podId: string | null;
  exam: string | null;
  href: string;
  meta?: string;
}

const eventInput = z.object({
  kind: z.enum(['pod_meeting', 'webinar', 'general']),
  title: text(1, 160, 'Название'),
  description: z.string().trim().max(4000).default(''),
  podId: z.string().uuid().optional(),
  exam: z.enum(['SAT', 'IELTS', 'AP', 'NUET']).optional(),
  audience: z.enum(['pod', 'exam', 'all']),
  startLocal: z.string(),
  durationMin: z.coerce.number().int().min(15, 'Минимум 15 минут').max(480, 'Максимум 8 часов'),
  meetingUrl: z.string().trim().max(500).optional(),
  requiresRegistration: z.boolean().default(false),
});

function assertCanCreate(a: Actor, d: z.infer<typeof eventInput>) {
  if (d.audience === 'pod') {
    if (!d.podId) throw invalid('Выберите Pod');
    assertCanManagePod(a, d.podId);
  } else {
    assertCan(a, 'events.general.manage');
  }
}

async function scheduleReminder(q: Queryable, ev: { id: string; starts_at: Date }) {
  const at = new Date(new Date(ev.starts_at).getTime() - 60 * 60_000);
  if (at.getTime() > Date.now()) {
    await scheduleJob(q, { kind: 'meeting_reminder', runAt: at, key: `meeting_reminder:${ev.id}`, refType: 'event', refId: ev.id });
  }
}

async function podAudience(q: Queryable, podId: string) {
  const rows = await q.query<{ user_id: string }>(`select user_id from pod_memberships where pod_id=$1 and left_at is null`, [podId]);
  return rows.map((r) => r.user_id);
}

export async function createEvent(q: Queryable, a: Actor, input: z.input<typeof eventInput>, opts: { rescheduledFrom?: string } = {}) {
  const d = parse(eventInput, input);
  assertCanCreate(a, d);
  const start = parseKzLocal(d.startLocal);
  if (!start) throw invalid('Укажите дату и время начала');
  if (start.getTime() < Date.now() - 60_000) throw invalid('Время начала уже прошло');
  const end = new Date(start.getTime() + d.durationMin * 60_000);
  // Real meeting link pasted by the organiser. We never generate a Meet URL.
  const url = d.meetingUrl ? safeHttpUrl(d.meetingUrl, { hosts: MEETING_HOSTS, field: 'Ссылка на встречу' }) : null;
  const [pod] = d.podId ? await q.query(`select exam from pods where id=$1 and archived_at is null`, [d.podId]) : [null];
  if (d.audience === 'pod' && !pod) throw notFound('Pod не найден');
  const [ev] = await q.query(
    `insert into events (kind, title, description, audience, pod_id, exam, organizer_id, starts_at, ends_at,
                         meeting_url, requires_registration, rescheduled_from, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8::timestamptz,$9::timestamptz,$10,$11,$12,$7) returning *`,
    [d.audience === 'pod' ? 'pod_meeting' : d.kind, d.title, d.description, d.audience,
     d.audience === 'pod' ? d.podId : null, d.audience === 'pod' ? pod.exam : d.audience === 'exam' ? d.exam : null,
     a.id, start.toISOString(), end.toISOString(), url, d.requiresRegistration, opts.rescheduledFrom ?? null],
  );
  await scheduleReminder(q, ev);
  if (ev.pod_id) {
    await notify(q, await podAudience(q, ev.pod_id), {
      kind: opts.rescheduledFrom ? 'meeting_rescheduled' : 'meeting_new',
      title: opts.rescheduledFrom ? `Встреча перенесена: ${ev.title}` : `Новая встреча: ${ev.title}`,
      body: `${formatDateTime(ev.starts_at)} (Астана)`,
      link: `/app/calendar/${ev.id}`,
      dedupeKey: `meeting_new:${ev.id}`,
    });
  }
  await audit(q, a.id, 'event.create', { type: 'event', id: ev.id }, { audience: ev.audience, podId: ev.pod_id });
  return ev;
}

export async function cancelEvent(q: Queryable, a: Actor, eventId: string, reason: string) {
  const [ev] = await q.query(`select * from events where id=$1`, [eventId]);
  if (!ev) throw notFound('Событие не найдено');
  if (ev.pod_id) assertCanManagePod(a, ev.pod_id);
  else assertCan(a, 'events.general.manage');
  if (ev.status === 'cancelled') return ev;
  const [c] = await q.query(
    `update events set status='cancelled', cancelled_at=now(), cancel_reason=$2 where id=$1 returning *`,
    [eventId, reason.trim().slice(0, 500) || null],
  );
  await cancelJobs(q, 'event', eventId); // reminders stop
  const audienceIds = ev.pod_id ? await podAudience(q, ev.pod_id)
    : (await q.query<{ user_id: string }>(`select user_id from event_registrations where event_id=$1 and status='going'`, [eventId])).map((r) => r.user_id);
  await notify(q, audienceIds, {
    kind: 'meeting_cancelled', title: `Отменено: ${ev.title}`, body: reason || '', link: `/app/calendar/${eventId}`,
    dedupeKey: `meeting_cancelled:${eventId}`,
  });
  await audit(q, a.id, 'event.cancel', { type: 'event', id: eventId }, { reason });
  return c;
}

/** Reschedule = cancel the old event + create a new one linked with rescheduled_from. */
export async function rescheduleEvent(q: Queryable, a: Actor, eventId: string, startLocal: string, durationMin: number) {
  const [ev] = await q.query(`select * from events where id=$1`, [eventId]);
  if (!ev) throw notFound('Событие не найдено');
  if (ev.status === 'cancelled') throw invalid('Событие уже отменено');
  await cancelEvent(q, a, eventId, 'Перенесено на другое время');
  return createEvent(q, a, {
    kind: ev.kind === 'pod_meeting' ? 'pod_meeting' : ev.kind === 'webinar' ? 'webinar' : 'general',
    title: ev.title, description: ev.description, podId: ev.pod_id ?? undefined, exam: ev.exam ?? undefined,
    audience: ev.audience, startLocal, durationMin, meetingUrl: ev.meeting_url ?? undefined,
    requiresRegistration: ev.requires_registration,
  }, { rescheduledFrom: eventId });
}

function canSeeEvent(a: Actor, ev: { audience: string; pod_id: string | null; exam: string | null }) {
  if (ev.audience === 'all') return true;
  if (ev.audience === 'pod') return Boolean(ev.pod_id && canViewPod(a, ev.pod_id));
  return Boolean(ev.exam && a.examTracks.includes(ev.exam as never)) || isOps(a) || can(a, 'events.general.manage');
}

export async function getEvent(q: Queryable, a: Actor, eventId: string) {
  const [ev] = await q.query(
    `select e.*, p.exam as pod_exam, p.number as pod_number, o.display_name as organizer_name,
            r.status as my_registration, att.status as my_attendance,
            nx.id as rescheduled_to
       from events e
       left join pods p on p.id = e.pod_id
       left join profiles o on o.id = e.organizer_id
       left join event_registrations r on r.event_id = e.id and r.user_id = $2
       left join attendance att on att.event_id = e.id and att.user_id = $2
       left join events nx on nx.rescheduled_from = e.id
      where e.id = $1`,
    [eventId, a.id],
  );
  if (!ev || !canSeeEvent(a, ev)) throw notFound('Событие не найдено или недоступно');
  const resources = await q.query(`select * from resources where event_id=$1 order by created_at`, [eventId]);
  const recordings = await q.query(`select id, title from lessons where event_id=$1 and published_at is not null`, [eventId]);
  const canManage = ev.pod_id ? canManagePod(a, ev.pod_id) : can(a, 'events.general.manage');
  return { event: ev, resources, recordings, canManage };
}

/** Calendar feed for a period: visible events + the actor's own assignment deadlines. */
export async function calendarItems(
  q: Queryable, a: Actor,
  range: { from: Date; to: Date; podId?: string; exam?: string; kinds?: EventKind[] },
): Promise<CalendarItem[]> {
  const podIds = [...new Set([...a.memberPodIds, ...a.mentorPodIds])];
  const staff = isOps(a) || can(a, 'events.general.manage');
  const events = await q.query(
    `select e.*, p.exam as pod_exam, p.number as pod_number from events e left join pods p on p.id = e.pod_id
      where e.starts_at < $2::timestamptz and e.ends_at > $1::timestamptz
        and (e.audience = 'all'
          or (e.audience = 'pod' and e.pod_id = any($3::uuid[]))
          or (e.audience = 'exam' and (e.exam = any($4::text[]) or $5)))
        and ($6::uuid is null or e.pod_id = $6)
        and ($7::text is null or coalesce(e.exam, p.exam) = $7)
      order by e.starts_at`,
    [range.from.toISOString(), range.to.toISOString(), podIds, a.examTracks, staff, range.podId ?? null, range.exam ?? null],
  );
  const deadlines = await q.query(
    `select asg.id, asg.title, asg.due_at, asg.pod_id, p.exam, p.number from assignment_recipients r
       join assignments asg on asg.id = r.assignment_id join pods p on p.id = asg.pod_id
      where r.user_id = $1 and asg.due_at between $2::timestamptz and $3::timestamptz
        and ($4::uuid is null or asg.pod_id = $4) and ($5::text is null or p.exam = $5)`,
    [a.id, range.from.toISOString(), range.to.toISOString(), range.podId ?? null, range.exam ?? null],
  );
  const items: CalendarItem[] = [
    ...events.map((e) => ({
      id: e.id, kind: e.kind as EventKind, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, status: e.status,
      podId: e.pod_id, exam: e.exam ?? e.pod_exam, href: `/app/calendar/${e.id}`,
      meta: e.pod_exam ? `${e.pod_exam} Pod ${e.pod_number}` : e.audience === 'all' ? 'Для всех' : e.exam ?? undefined,
    })),
    ...deadlines.map((d) => ({
      id: `deadline-${d.id}`, kind: 'deadline' as const, title: d.title, startsAt: d.due_at, endsAt: d.due_at,
      status: 'scheduled' as const, podId: d.pod_id, exam: d.exam, href: `/app/assignments/${d.id}`, meta: `${d.exam} Pod ${d.number}`,
    })),
  ];
  const filtered = range.kinds?.length ? items.filter((i) => range.kinds!.includes(i.kind)) : items;
  return filtered.sort((x, y) => new Date(x.startsAt).getTime() - new Date(y.startsAt).getTime());
}

export async function setRegistration(q: Queryable, a: Actor, eventId: string, going: boolean) {
  const { event } = await getEvent(q, a, eventId);
  if (event.status !== 'scheduled') throw invalid('Событие отменено');
  await q.query(
    `insert into event_registrations (event_id, user_id, status) values ($1,$2,$3)
     on conflict (event_id, user_id) do update set status = excluded.status, updated_at = now()`,
    [eventId, a.id, going ? 'going' : 'not_going'],
  );
}

/** Attendance sheet: roster at meeting time. "Не отмечен" never turns into "Отсутствовал" on its own. */
export async function attendanceSheet(q: Queryable, a: Actor, eventId: string) {
  const [ev] = await q.query(`select * from events where id=$1`, [eventId]);
  if (!ev || !ev.pod_id) throw notFound('Ведомость доступна для встреч Pod');
  assertCanManagePod(a, ev.pod_id);
  const rows = await q.query(
    `select pm.user_id, pr.display_name, coalesce(att.status, 'unmarked') as status, att.marked_at, mb.display_name as marked_by
       from pod_memberships pm join profiles pr on pr.id = pm.user_id
       left join attendance att on att.event_id = $1 and att.user_id = pm.user_id
       left join profiles mb on mb.id = att.marked_by
      where pm.pod_id = $2 and pm.joined_at <= $3::timestamptz and (pm.left_at is null or pm.left_at >= $3::timestamptz)
      order by pr.display_name`,
    [eventId, ev.pod_id, new Date(ev.starts_at).toISOString()],
  );
  return { event: ev, rows };
}

export async function markAttendance(q: Queryable, a: Actor, eventId: string, marks: { userId: string; status: string }[]) {
  const [ev] = await q.query(`select * from events where id=$1`, [eventId]);
  if (!ev || !ev.pod_id) throw notFound('Встреча не найдена');
  assertCanManagePod(a, ev.pod_id);
  if (ev.status === 'cancelled') throw invalid('Встреча отменена');
  if (new Date(ev.starts_at) > new Date()) throw invalid('Посещаемость отмечается после начала встречи');
  const allowed = new Set((await attendanceSheet(q, a, eventId)).rows.map((r) => r.user_id));
  for (const m of marks) {
    if (!allowed.has(m.userId)) throw forbidden('Участник не состоял в Pod на момент встречи');
    if (!['present', 'absent', 'excused', 'unmarked'].includes(m.status)) throw invalid('Неизвестный статус');
    await q.query(
      `insert into attendance (event_id, user_id, status, marked_by, marked_at) values ($1,$2,$3,$4,now())
       on conflict (event_id, user_id) do update set status = excluded.status, marked_by = excluded.marked_by, marked_at = now()`,
      [eventId, m.userId, m.status, a.id],
    );
  }
  await audit(q, a.id, 'attendance.mark', { type: 'event', id: eventId }, { count: marks.length });
}

export async function addEventResource(q: Queryable, a: Actor, eventId: string, title: string, url: string) {
  const [ev] = await q.query(`select * from events where id=$1`, [eventId]);
  if (!ev) throw notFound('Событие не найдено');
  if (ev.pod_id) assertCanManagePod(a, ev.pod_id);
  else assertCan(a, 'events.general.manage');
  const t = parse(text(1, 160, 'Название'), title);
  await q.query(`insert into resources (event_id, pod_id, title, url, created_by) values ($1,$2,$3,$4,$5)`,
    [eventId, ev.pod_id, t, safeHttpUrl(url), a.id]);
  if (ev.pod_id) {
    await notify(q, await podAudience(q, ev.pod_id), { kind: 'material_new', title: `Новый материал: ${t}`, link: `/app/calendar/${eventId}` });
  }
}

export async function podMeetings(q: Queryable, a: Actor, podId: string) {
  assertCanManagePod(a, podId);
  return q.query(
    `select e.*, (select count(*)::int from attendance at where at.event_id = e.id and at.status <> 'unmarked') as marked
       from events e where e.pod_id = $1 order by e.starts_at desc limit 60`,
    [podId],
  );
}

/** The organiser pastes a real meeting link (Google Meet, Zoom, …). We never generate one. */
export async function setMeetingUrl(q: Queryable, a: Actor, eventId: string, url: string) {
  const [ev] = await q.query(`select * from events where id=$1`, [eventId]);
  if (!ev) throw notFound('Событие не найдено');
  if (ev.pod_id) assertCanManagePod(a, ev.pod_id);
  else assertCan(a, 'events.general.manage');
  const clean = url.trim() ? safeHttpUrl(url, { hosts: MEETING_HOSTS, field: 'Ссылка на встречу' }) : null;
  await q.query(`update events set meeting_url=$2 where id=$1`, [eventId, clean]);
  await audit(q, a.id, 'event.meeting_url', { type: 'event', id: eventId }, { set: Boolean(clean) });
}
