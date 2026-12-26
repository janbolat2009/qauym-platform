import 'server-only';
import { z } from 'zod';
import type { Queryable } from '../db/client';
import { assertCanManageCore, type Actor } from '../authz';
import { conflict, invalid, isUniqueViolation, notFound } from '../errors';
import { audit, cancelJobs, eventAudience, notify, scheduleMeetingReminders } from '../platform';
import { MEETING_HOSTS, parse, safeHttpUrl, text } from '../validation';
import { addDays, kzDayKey, kzWeekday, parseKzLocal } from '@/lib/time';

/*
 * Weekly meetings. The schedule lives in meeting_series; the minute run keeps ordinary events
 * for the next two weeks. A skipped or moved week is never created again (events.series_date).
 */

const HORIZON_DAYS = 14;
export const CORE_DEFAULTS = { title: 'Созвон core team', weekday: 6, time: '20:00', durationMin: 60 };

const EVERY = ['каждое воскресенье', 'каждый понедельник', 'каждый вторник', 'каждую среду', 'каждый четверг', 'каждую пятницу', 'каждую субботу'];
export const everyWeekday = (weekday: number) => EVERY[weekday];

const seriesInput = z.object({
  title: text(1, 160, 'Название'),
  description: z.string().trim().max(4000, 'Описание: до 4000 символов').default(''),
  weekday: z.number({ message: 'Выберите день недели' }).int().min(0, 'Выберите день недели').max(6, 'Выберите день недели'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Укажите время начала'),
  durationMin: z.number({ message: 'Укажите длительность' }).int().min(15, 'Минимум 15 минут').max(480, 'Максимум 8 часов'),
  meetingFormat: z.enum(['online', 'offline']).default('online'),
  location: z.string().trim().max(300, 'Место: до 300 символов').default(''),
  meetingUrl: z.string().trim().max(500, 'Ссылка слишком длинная').default(''),
});

interface SeriesRow {
  id: string; audience: 'core'; title: string; description: string; weekday: number; start_time: string; duration_min: number;
  meeting_format: 'online' | 'offline'; location: string | null; meeting_url: string | null; created_by: string | null; updated_by: string | null;
}

/** Creates or changes the single active core team schedule. */
export async function saveCoreSeries(q: Queryable, a: Actor, input: z.input<typeof seriesInput>): Promise<{ id: string }> {
  assertCanManageCore(a);
  const d = parse(seriesInput, input);
  const offline = d.meetingFormat === 'offline';
  if (offline && !d.location) throw invalid('Укажите место встречи');
  const url = !offline && d.meetingUrl ? safeHttpUrl(d.meetingUrl, { hosts: MEETING_HOSTS, field: 'Ссылка на встречу' }) : null;
  const values = [d.title, d.description, d.weekday, d.time, d.durationMin, d.meetingFormat, offline ? d.location : null, url, a.id];

  const [current] = await q.query<SeriesRow>(`select * from meeting_series where audience='core' and ended_at is null for update`);
  const moved = Boolean(current) && (current.weekday !== d.weekday || current.start_time !== d.time);
  let id = current?.id;
  if (current) {
    await q.query(
      `update meeting_series set title=$1, description=$2, weekday=$3, start_time=$4, duration_min=$5, meeting_format=$6,
              location=$7, meeting_url=$8, updated_by=$9, updated_at=now() where id=$10`, [...values, id]);
    if (moved) await cancelUpcoming(q, current.id, 'Изменилось расписание', true);
    else await q.query(
      `update events set title=$2, description=$3, ends_at=starts_at + make_interval(mins => $4), meeting_format=$5, location=$6, meeting_url=$7
        where series_id=$1 and status='scheduled' and starts_at > now()`,
      [id, d.title, d.description, d.durationMin, d.meetingFormat, offline ? d.location : null, url]);
  } else {
    try {
      const [row] = await q.query<{ id: string }>(
        `insert into meeting_series (audience, title, description, weekday, start_time, duration_min, meeting_format, location, meeting_url, created_by, updated_by)
         values ('core',$1,$2,$3,$4,$5,$6,$7,$8,$9,$9) returning id`, values);
      id = row.id;
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict('Расписание уже создано. Обновите страницу');
      throw e;
    }
  }
  await ensureSeriesOccurrences(q);
  if (!current || moved) {
    const [next] = await q.query<{ id: string }>(
      `select id from events where series_id=$1 and status='scheduled' and starts_at > now() order by starts_at limit 1`, [id]);
    await tellCoreTeam(q, a, next.id, {
      kind: moved ? 'meeting_rescheduled' : 'meeting_new',
      title: `${moved ? 'Новое время' : 'Новая встреча'}: ${d.title}, ${everyWeekday(d.weekday)} в ${d.time}`,
    });
  }
  await audit(q, a.id, current ? 'series.update' : 'series.create', { type: 'meeting_series', id }, { weekday: d.weekday, time: d.time });
  return { id };
}

export async function stopCoreSeries(q: Queryable, a: Actor): Promise<void> {
  assertCanManageCore(a);
  const [series] = await q.query<SeriesRow>(
    `update meeting_series set ended_at=now(), updated_by=$1, updated_at=now() where audience='core' and ended_at is null returning *`, [a.id]);
  if (!series) throw notFound('Расписание не найдено');
  const [first] = await cancelUpcoming(q, series.id, 'Расписание остановлено', false);
  if (first) await tellCoreTeam(q, a, first, { kind: 'meeting_cancelled', title: `Больше не проводится: ${series.title}` });
  await audit(q, a.id, 'series.stop', { type: 'meeting_series', id: series.id });
}

/** `freeDates`: the new schedule may use the same days again. Returns the cancelled ids, earliest first. */
async function cancelUpcoming(q: Queryable, seriesId: string, reason: string, freeDates: boolean): Promise<string[]> {
  const rows = await q.query<{ id: string; starts_at: Date }>(
    `update events set status='cancelled', cancelled_at=now(), cancel_reason=$2,
            series_date = case when $3 then null else series_date end
      where series_id=$1 and status='scheduled' and starts_at > now() returning id, starts_at`, [seriesId, reason, freeDates]);
  for (const row of rows) await cancelJobs(q, 'event', row.id);
  return rows.sort((x, y) => new Date(x.starts_at).getTime() - new Date(y.starts_at).getTime()).map((row) => row.id);
}

async function tellCoreTeam(q: Queryable, a: Actor, eventId: string, n: { kind: string; title: string }) {
  const people = (await eventAudience(q, eventId)).filter((id) => id !== a.id);
  await notify(q, people, { ...n, link: `/app/calendar/${eventId}`, dedupeKey: `${n.kind}:${eventId}` });
}

function upcomingStarts(weekday: number, time: string, now: Date) {
  const today = kzDayKey(now);
  const limit = now.getTime() + HORIZON_DAYS * 86_400_000;
  const out: { day: string; start: Date }[] = [];
  for (let i = 0; i <= HORIZON_DAYS; i++) {
    const day = addDays(today, i);
    const start = kzWeekday(day) === weekday ? parseKzLocal(`${day}T${time}`) : null;
    if (start && start > now && start.getTime() <= limit) out.push({ day, start });
  }
  return out;
}

/** Adds the missing meetings of every active schedule. Call inside a transaction; safe to repeat. */
export async function ensureSeriesOccurrences(q: Queryable, now = new Date()): Promise<number> {
  // The lock waits for a schedule that is being changed right now.
  const series = await q.query<SeriesRow>('select * from meeting_series where ended_at is null order by id for update');
  let created = 0;
  for (const s of series) {
    for (const { day, start } of upcomingStarts(s.weekday, s.start_time, now)) {
      const [event] = await q.query<{ id: string; starts_at: Date }>(
        `insert into events (kind, title, description, audience, organizer_id, starts_at, ends_at, meeting_url, meeting_format,
                             location, created_by, series_id, series_date)
         values ('general',$1,$2,$3,$4,$5::timestamptz,$6::timestamptz,$7,$8,$9,$4,$10,$11::date)
         on conflict (series_id, series_date) do nothing returning id, starts_at`,
        [s.title, s.description, s.audience, s.updated_by ?? s.created_by, start.toISOString(),
         new Date(start.getTime() + s.duration_min * 60_000).toISOString(), s.meeting_url, s.meeting_format, s.location, s.id, day]);
      if (!event) continue;
      await scheduleMeetingReminders(q, event);
      created++;
    }
  }
  return created;
}

/** The schedule, its nearest meetings (skipped weeks included) and who receives them. */
export async function coreSeries(q: Queryable, a: Actor) {
  assertCanManageCore(a);
  const [series] = await q.query<SeriesRow>(`select * from meeting_series where audience='core' and ended_at is null`);
  const meetings = series ? await q.query(
    `select e.id, e.starts_at, e.ends_at, e.status, e.cancel_reason, nx.id as rescheduled_to
       from events e left join events nx on nx.rescheduled_from = e.id
      where e.series_id=$1 and e.ends_at > now() and (e.status='scheduled' or e.series_date is not null) order by e.starts_at`, [series.id]) : [];
  const team = await q.query<{ id: string; display_name: string; avatar_url: string | null; roles: string[] }>(
    `select p.id, p.display_name, p.avatar_url, array_agg(r.label order by r.sort, r.label) as roles from (
       select user_id, case role when 'ceo' then 'CEO' else 'Chief of Staff' end as label, case role when 'ceo' then 0 else 1 end as sort
         from organization_role_assignments where role in ('ceo','chief_of_staff') and revoked_at is null
       union select m.user_id, 'Head, ' || d.name, 2 from department_memberships m join departments d on d.id = m.department_id
         where m.role='head' and m.ended_at is null and d.archived_at is null
     ) r join profiles p on p.id = r.user_id group by p.id, p.display_name, p.avatar_url order by min(r.sort), p.display_name`);
  return { series: series ?? null, meetings, team };
}
