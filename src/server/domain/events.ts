import { z } from 'zod';
import type { Queryable } from '../db/client';
import { assertCan, assertCanManageCore, assertCanManagePod, can, canManageCore, canManagePod, canViewCore, canViewPod, isOps, type Actor } from '../authz';
import { forbidden, invalid, notFound } from '../errors';
import { audit, cancelJobs, eventAudience, notify, scheduleMeetingReminders } from '../platform';
import { MEETING_HOSTS, parse, safeHttpUrl, text } from '../validation';
import { formatDateTime, parseKzLocal } from '@/lib/time';

export type EventKind = 'pod_meeting' | 'webinar' | 'deadline' | 'duel' | 'general' | 'personal' | 'reminder';
export const KIND_LABELS: Record<EventKind, string> = {
  pod_meeting: 'Встреча Pod',
  webinar: 'Вебинар',
  deadline: 'Дедлайн',
  duel: 'Дуэль',
  general: 'Общее событие',
  personal: 'Личное событие',
  reminder: 'Напоминание',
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
  audience: z.enum(['pod', 'exam', 'all', 'core']),
  startLocal: z.string(),
  durationMin: z.coerce.number().int().min(15, 'Минимум 15 минут').max(480, 'Максимум 8 часов'),
  meetingUrl: z.string().trim().max(500).optional(),
  meetingFormat: z.enum(['online','offline']).optional(),
  location: z.string().trim().max(300).optional(),
  requiresRegistration: z.boolean().default(false),
});

function assertCanCreate(a: Actor, d: z.infer<typeof eventInput>) {
  if (d.audience === 'pod') {
    if (!d.podId) throw invalid('Выберите Pod');
    assertCanManagePod(a, d.podId);
  } else if (d.audience === 'core') {
    assertCanManageCore(a);
  } else {
    assertCan(a, 'events.general.manage');
  }
}

type ManagedEvent = { audience: string; pod_id: string | null };
export const canManageEvent = (a: Actor, ev: ManagedEvent) =>
  ev.pod_id ? canManagePod(a, ev.pod_id) : ev.audience === 'core' ? canManageCore(a) : can(a, 'events.general.manage');
function assertCanManageEvent(a: Actor, ev: ManagedEvent) {
  if (ev.pod_id) assertCanManagePod(a, ev.pod_id);
  else if (ev.audience === 'core') assertCanManageCore(a);
  else assertCan(a, 'events.general.manage');
}

async function podAudience(q: Queryable, podId: string) {
  const rows = await q.query<{ user_id: string }>(`select user_id from pod_memberships where pod_id=$1 and left_at is null`, [podId]);
  return rows.map((r) => r.user_id);
}

export async function createEvent(q: Queryable, a: Actor, input: z.input<typeof eventInput>, opts: { rescheduledFrom?: string; seriesId?: string } = {}) {
  const d = parse(eventInput, input);
  assertCanCreate(a, d);
  const start = parseKzLocal(d.startLocal);
  if (!start) throw invalid('Укажите дату и время начала');
  if (start.getTime() < Date.now() - 60_000) throw invalid('Время начала уже прошло');
  const end = new Date(start.getTime() + d.durationMin * 60_000);
  // Real meeting link pasted by the organiser. We never generate a Meet URL.
  const url = d.meetingUrl ? safeHttpUrl(d.meetingUrl, { hosts: MEETING_HOSTS, field: 'Ссылка на встречу' }) : null;
  if(d.meetingFormat==='offline' && (!d.location||url)) throw invalid('Для офлайн-встречи укажите место, без ссылки на видеозвонок');
  const [pod] = d.podId ? await q.query(`select exam from pods where id=$1 and archived_at is null`, [d.podId]) : [null];
  if (d.audience === 'pod' && !pod) throw notFound('Pod не найден');
  const [ev] = await q.query(
    `insert into events (kind, title, description, audience, pod_id, exam, organizer_id, starts_at, ends_at,
                         meeting_url, requires_registration, rescheduled_from, created_by,meeting_format,location,series_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8::timestamptz,$9::timestamptz,$10,$11,$12,$7,$13,$14,$15) returning *`,
    [d.audience === 'pod' ? 'pod_meeting' : d.kind, d.title, d.description, d.audience,
     d.audience === 'pod' ? d.podId : null, d.audience === 'pod' ? pod.exam : d.audience === 'exam' ? d.exam : null,
     a.id, start.toISOString(), end.toISOString(), url, d.requiresRegistration, opts.rescheduledFrom ?? null,d.meetingFormat??(url?'online':null),d.location??null,opts.seriesId??null],
  );
  await scheduleMeetingReminders(q, ev);
  if (ev.pod_id || ev.audience === 'core') {
    const people = ev.pod_id ? await podAudience(q, ev.pod_id) : (await eventAudience(q, ev.id)).filter((id) => id !== a.id);
    await notify(q, people, {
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
  assertCanManageEvent(a, ev);
  if (ev.status === 'cancelled') return ev;
  if(ev.conducted_at) throw invalid('Проведённая встреча уже завершена');
  const [c] = await q.query(
    `update events set status='cancelled', cancelled_at=now(), cancel_reason=$2 where id=$1 returning *`,
    [eventId, reason.trim().slice(0, 500) || null],
  );
  await cancelJobs(q, 'event', eventId); // reminders stop
  const audienceIds = ev.pod_id ? await podAudience(q, ev.pod_id)
    : ev.audience === 'core' ? (await eventAudience(q, eventId)).filter((id) => id !== a.id)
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
    meetingFormat:ev.meeting_format??undefined,location:ev.location??undefined,
    requiresRegistration: ev.requires_registration,
  }, { rescheduledFrom: eventId, seriesId: ev.series_id ?? undefined });
}

export async function completeMeeting(q:Queryable,a:Actor,eventId:string) {
  const [e]=await q.query('select * from events where id=$1 for update',[eventId]);
  if(!e||!e.pod_id)throw notFound('Встреча не найдена');
  assertCanManagePod(a,e.pod_id);
  if(e.status==='cancelled'||new Date(e.starts_at)>new Date())throw invalid('Можно отметить только начавшуюся встречу');
  await q.query('update events set conducted_at=coalesce(conducted_at,now()) where id=$1',[eventId]);
  await cancelJobs(q,'event',eventId);
}

function canSeeEvent(a: Actor, ev: { audience: string; pod_id: string | null; exam: string | null; department_id?: string | null }) {
  if (ev.audience === 'all') return true;
  if (ev.audience === 'pod') return Boolean(ev.pod_id && canViewPod(a, ev.pod_id));
  if (ev.audience === 'core') return canViewCore(a);
  if (ev.audience === 'department') return a.departments.some((d) => d.departmentId === ev.department_id) || can(a, 'departments.view_all');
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
  const canManage = canManageEvent(a, ev);
  return { event: ev, resources, recordings, canManage };
}

/** Where the "join" button leads: the call while it is ahead or running, otherwise the meeting page. */
export async function meetingJoinTarget(q: Queryable, a: Actor, eventId: string): Promise<string> {
  const { event } = await getEvent(q, a, eventId);
  const open = event.status === 'scheduled' && new Date(event.ends_at) > new Date();
  return open && event.meeting_url ? event.meeting_url : `/app/calendar/${event.id}`;
}

// Shared visibility predicate for the calendar and dashboard; the first eight
// parameters are the same in both queries.
const visibleCalendarEvents = `e.starts_at < $2::timestamptz and e.ends_at > $1::timestamptz
        and (e.audience = 'all'
          or (e.audience = 'pod' and e.pod_id = any($3::uuid[]))
          or (e.audience = 'exam' and (e.exam = any($4::text[]) or $5))
          or (e.audience = 'department' and (e.department_id = any($6::uuid[]) or $7))
          or (e.audience = 'core' and $8))`;

function calendarScope(a: Actor, from: Date, to: Date) {
  // $6 / $7: my departments, and leadership that sees every department; $8: the core team
  return [from.toISOString(), to.toISOString(), [...new Set([...a.memberPodIds, ...a.mentorPodIds])], a.examTracks,
    isOps(a) || can(a, 'events.general.manage'), a.departments.map((d) => d.departmentId), can(a, 'departments.view_all'), canViewCore(a)];
}

function calendarMeta(e: { pod_exam?: string; pod_number?: number; audience: string; exam?: string }) {
  return e.pod_exam ? `${e.pod_exam} Pod ${e.pod_number}` : e.audience === 'all' ? 'Для всех' : e.audience === 'core' ? 'Core team' : e.exam ?? undefined;
}

/** Fetch only the earliest scheduled visible meeting, without its unused resources. */
export async function nextMeeting(q: Queryable, a: Actor, from: Date, to: Date) {
  const [meeting] = await q.query(
    `select e.id, e.title, e.starts_at, e.meeting_format, e.location, e.meeting_url,
            p.exam as pod_exam, p.number as pod_number, e.audience, e.exam
       from events e left join pods p on p.id=e.pod_id
      where e.kind='pod_meeting' and e.status='scheduled' and ${visibleCalendarEvents}
      order by e.starts_at limit 1`, calendarScope(a, from, to),
  );
  return meeting ? { ...meeting, meta: calendarMeta(meeting) } : null;
}

/** Calendar feed for a period: visible events + the actor's own assignment deadlines. */
export async function calendarItems(
  q: Queryable, a: Actor,
  range: { from: Date; to: Date; podId?: string; exam?: string; kinds?: EventKind[] },
): Promise<CalendarItem[]> {
  const kinds = range.kinds?.length ? range.kinds : null;
  const wants = (...sources: EventKind[]) => !kinds || sources.some(kind => kinds.includes(kind));
  const [events, deadlines, personal] = await Promise.all([
    wants('pod_meeting', 'webinar', 'deadline', 'duel', 'general') ? q.query(
    `select e.*, p.exam as pod_exam, p.number as pod_number from events e left join pods p on p.id = e.pod_id
      where ${visibleCalendarEvents}
        and ($9::uuid is null or e.pod_id = $9)
        and ($10::text is null or coalesce(e.exam, p.exam) = $10)
        and ($11::text[] is null or e.kind = any($11))
      order by e.starts_at`,
    [...calendarScope(a, range.from, range.to), range.podId ?? null, range.exam ?? null, kinds],
    ) : Promise.resolve([]),
    wants('deadline') ? q.query(
    `select asg.id, asg.title, asg.due_at, asg.pod_id, p.exam, p.number from assignment_recipients r
       join assignments asg on asg.id = r.assignment_id join pods p on p.id = asg.pod_id
      where r.user_id = $1 and asg.due_at between $2::timestamptz and $3::timestamptz
        and ($4::uuid is null or asg.pod_id = $4) and ($5::text is null or p.exam = $5)`,
    [a.id, range.from.toISOString(), range.to.toISOString(), range.podId ?? null, range.exam ?? null],
    ) : Promise.resolve([]),
    !range.podId && !range.exam && wants('personal', 'reminder') ? q.query(
      `select * from personal_events where user_id=$1 and starts_at >= $2::timestamptz and starts_at < $3::timestamptz and ($4::text[] is null or kind=any($4))`,
      [a.id, range.from.toISOString(), range.to.toISOString(), kinds],
    ) : Promise.resolve([]),
  ]);
  const items: CalendarItem[] = [
    ...events.map((e) => ({
      id: e.id, kind: e.kind as EventKind, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, status: e.status,
      podId: e.pod_id, exam: e.exam ?? e.pod_exam, href: `/app/calendar/${e.id}`,
      meta: calendarMeta(e),
    })),
    ...deadlines.map((d) => ({
      id: `deadline-${d.id}`, kind: 'deadline' as const, title: d.title, startsAt: d.due_at, endsAt: d.due_at,
      status: 'scheduled' as const, podId: d.pod_id, exam: d.exam, href: `/app/assignments/${d.id}`, meta: `${d.exam} Pod ${d.number}`,
    })),
  ];
  items.push(...personal.map(e=>({id:e.id,kind:e.kind as EventKind,title:e.title,startsAt:e.starts_at,endsAt:e.starts_at,status:'scheduled' as const,podId:null,exam:null,href:'/app/calendar/personal?event='+e.id})));
  return items.sort((x, y) => new Date(x.startsAt).getTime() - new Date(y.startsAt).getTime());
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
  assertCanManageEvent(a, ev);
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
  assertCanManageEvent(a, ev);
  const clean = url.trim() ? safeHttpUrl(url, { hosts: MEETING_HOSTS, field: 'Ссылка на встречу' }) : null;
  if(clean&&ev.meeting_format==='offline') throw invalid('У офлайн-встречи нет ссылки на видеозвонок');
  await q.query(`update events set meeting_url=$2 where id=$1`, [eventId, clean]);
  await audit(q, a.id, 'event.meeting_url', { type: 'event', id: eventId }, { set: Boolean(clean) });
}
