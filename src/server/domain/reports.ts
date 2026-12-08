import { z } from 'zod';
import type { Queryable } from '../db/client';
import { assertCan, assertCanManagePod, type Actor } from '../authz';
import { conflict, invalid, notFound } from '../errors';
import { audit, notify } from '../platform';
import { parse } from '../validation';
import { addDays, kzDayStart } from '@/lib/time';

/**
 * Collection window: from 00:00 of the start day (Astana, UTC+5) for exactly
 * seven calendar days. due_at is exclusive: a report saved at or after
 * due_at is "Поздно". Example: start 2026-12-07 → window 7 Dec 00:00 – 14 Dec 00:00.
 */
export function cycleWindow(startsOn: string) {
  return { opensAt: kzDayStart(startsOn), dueAt: kzDayStart(addDays(startsOn, 7)) };
}

export async function createCycle(q: Queryable, a: Actor, startsOn: string) {
  assertCan(a, 'ops.reports.manage');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) throw invalid('Укажите дату начала');
  const { opensAt, dueAt } = cycleWindow(startsOn);
  const [dup] = await q.query(`select 1 from report_cycles where starts_on=$1`, [startsOn]);
  if (dup) throw conflict('Сбор с этой датой уже существует');
  const [c] = await q.query(
    `insert into report_cycles (starts_on, opens_at, due_at, created_by) values ($1,$2::timestamptz,$3::timestamptz,$4) returning *`,
    [startsOn, opensAt.toISOString(), dueAt.toISOString(), a.id]);
  const mentors = await q.query<{ mentor_id: string }>(
    `select distinct ma.mentor_id from mentor_assignments ma join pods p on p.id=ma.pod_id where ma.ended_at is null and p.archived_at is null`);
  await notify(q, mentors.map((m) => m.mentor_id), { kind: 'report_cycle', title: 'Открыт сбор недельных отчётов', link: '/app/mentor', dedupeKey: `report_cycle:${c.id}` });
  await audit(q, a.id, 'report_cycle.create', { type: 'report_cycle', id: c.id }, { startsOn });
  return c;
}

/** Current request for a Pod: the latest opened cycle. A new mentor sees it immediately. */
export async function currentCycle(q: Queryable) {
  const [c] = await q.query(`select * from report_cycles where opens_at <= now() order by opens_at desc limit 1`);
  return c ?? null;
}

const reportSchema = z.object({
  done: z.string().trim().max(4000),
  meetings: z.string().trim().max(4000),
  attendanceNotes: z.string().trim().max(4000),
  problems: z.string().trim().max(4000),
  helpNeeded: z.string().trim().max(4000),
});

export async function submitReport(q: Queryable, a: Actor, cycleId: string, podId: string, input: z.input<typeof reportSchema>) {
  assertCanManagePod(a, podId);
  const d = parse(reportSchema, input);
  if (!d.done) throw invalid('Опишите, что сделано за неделю');
  const [c] = await q.query(`select * from report_cycles where id=$1`, [cycleId]);
  if (!c) throw notFound('Сбор не найден');
  if (new Date(c.opens_at) > new Date()) throw invalid('Сбор ещё не открыт');
  const [r] = await q.query(
    `insert into pod_reports (cycle_id, pod_id, author_id, done, meetings, attendance_notes, problems, help_needed, is_late)
     values ($1,$2,$3,$4,$5,$6,$7,$8, now() >= $9::timestamptz)
     on conflict (cycle_id, pod_id) do update set
       author_id = excluded.author_id, done = excluded.done, meetings = excluded.meetings,
       attendance_notes = excluded.attendance_notes, problems = excluded.problems, help_needed = excluded.help_needed,
       submitted_at = now(), is_late = pod_reports.is_late or excluded.is_late, version = pod_reports.version + 1
     returning *`,
    [cycleId, podId, a.id, d.done, d.meetings, d.attendanceNotes, d.problems, d.helpNeeded, new Date(c.due_at).toISOString()]);
  await q.query(
    `insert into pod_report_versions (report_id, version, author_id, payload, is_late) values ($1,$2,$3,$4::jsonb,$5)`,
    [r.id, r.version, a.id, JSON.stringify(d), r.is_late]);
  await audit(q, a.id, 'report.submit', { type: 'pod_report', id: r.id }, { version: r.version });
  return r;
}

export async function reportFor(q: Queryable, a: Actor, cycleId: string, podId: string) {
  assertCanManagePod(a, podId);
  const [r] = await q.query(
    `select r.*, p.display_name as author_name from pod_reports r join profiles p on p.id=r.author_id where r.cycle_id=$1 and r.pod_id=$2`,
    [cycleId, podId]);
  const versions = r
    ? await q.query(`select v.version, v.saved_at, v.is_late, p.display_name from pod_report_versions v join profiles p on p.id=v.author_id where v.report_id=$1 order by v.version desc`, [r.id])
    : [];
  return { report: r ?? null, versions };
}

export async function reportHistory(q: Queryable, a: Actor, podId: string) {
  assertCanManagePod(a, podId);
  return q.query(
    `select c.starts_on, c.due_at, r.id, r.submitted_at, r.is_late, r.version, p.display_name as author
       from report_cycles c left join pod_reports r on r.cycle_id=c.id and r.pod_id=$1 left join profiles p on p.id=r.author_id
      where c.opens_at <= now() order by c.starts_on desc limit 30`, [podId]);
}

/** Operations summary: every active Pod for a cycle with missing / on-time / late state. */
export async function cycleSummary(q: Queryable, a: Actor, cycleId: string) {
  assertCan(a, 'ops.reports.manage');
  const [c] = await q.query(`select * from report_cycles where id=$1`, [cycleId]);
  if (!c) throw notFound('Сбор не найден');
  const rows = await q.query(
    `select po.id as pod_id, po.exam, po.number, mp.display_name as mentor, r.id as report_id, r.submitted_at, r.is_late,
            r.version, ap.display_name as author, r.done, r.problems, r.help_needed, r.meetings, r.attendance_notes
       from pods po
       left join mentor_assignments ma on ma.pod_id=po.id and ma.ended_at is null
       left join profiles mp on mp.id=ma.mentor_id
       left join pod_reports r on r.pod_id=po.id and r.cycle_id=$1
       left join profiles ap on ap.id=r.author_id
      where po.created_at < $2::timestamptz and (po.archived_at is null or po.archived_at > $3::timestamptz)
      order by po.exam, po.number`,
    [cycleId, new Date(c.due_at).toISOString(), new Date(c.opens_at).toISOString()]);
  return { cycle: c, rows };
}

export async function listCycles(q: Queryable) {
  return q.query(
    `select c.*, (select count(*)::int from pod_reports r where r.cycle_id=c.id) as submitted,
            (select count(*)::int from pod_reports r where r.cycle_id=c.id and r.is_late) as late
       from report_cycles c order by c.starts_on desc limit 52`);
}
