import type { Queryable } from '../db/client';
import type { Actor } from '../authz';
import { addDays, dayDiff, kzDayKey, kzDayStart } from '@/lib/time';

export type PeriodKey = '7d' | '10d' | '30d' | 'month';
export const PERIOD_LABELS: Record<PeriodKey, string> = {
  '7d': '7 дней', '10d': '10 дней', '30d': '30 дней', month: 'Текущий месяц',
};

export function periodRange(p: PeriodKey, today = kzDayKey()): { from: string; to: string; days: number } {
  if (p === 'month') {
    const from = `${today.slice(0, 7)}-01`;
    return { from, to: today, days: dayDiff(from, today) + 1 };
  }
  const n = p === '7d' ? 7 : p === '10d' ? 10 : 30;
  return { from: addDays(today, -(n - 1)), to: today, days: n };
}

export interface ProgressDay { day: string; answers: number; correct: number; submissions: number; active: boolean }

export interface Progress {
  range: { from: string; to: string; days: number };
  scope: { podId: string | null };
  assignments: { assigned: number; submitted: number; onTime: number; late: number };
  accuracy: { correct: number; total: number; byExam: { exam: string; correct: number; total: number }[] };
  activeDays: number;
  streak: number;
  lessons: { player: number; manual: number };
  attendance: { present: number; absent: number; excused: number; unmarked: number };
  duels: { wins: number; draws: number; losses: number; points: number };
  series: ProgressDay[];
  previous: { accuracyTotal: number; accuracyCorrect: number; submitted: number } | null;
}

async function activityDays(q: Queryable, userId: string, fromIso: string, toIso: string) {
  const rows = await q.query<{ d: string }>(
    `select distinct d from (
       select kz_day::text as d from attempts where user_id=$1 and answered_at >= $2::timestamptz and answered_at < $3::timestamptz
       union all select to_char(sv.saved_at + interval '5 hours', 'YYYY-MM-DD') from submission_versions sv
         join submissions s on s.id = sv.submission_id where s.user_id=$1 and sv.saved_at >= $2::timestamptz and sv.saved_at < $3::timestamptz
       union all select to_char(completed_at + interval '5 hours', 'YYYY-MM-DD') from lesson_progress
         where user_id=$1 and completed_at >= $2::timestamptz and completed_at < $3::timestamptz
       union all select to_char(answered_at + interval '5 hours', 'YYYY-MM-DD') from duel_answers
         where user_id=$1 and answered_at >= $2::timestamptz and answered_at < $3::timestamptz
     ) t`,
    [userId, fromIso, toIso],
  );
  return new Set(rows.map((r) => r.d));
}

/** Streak: consecutive Kazakhstan days with any study activity, ending today (or yesterday if today is still empty). */
export function computeStreak(days: Set<string>, today: string) {
  let cursor = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(cursor)) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

/** Lightweight summary shared by the dashboard and full progress report. */
export async function assignmentProgress(q: Queryable, userId: string, range: { from: string; to: string }, podId: string | null = null): Promise<Progress['assignments']> {
  const fromIso = kzDayStart(range.from).toISOString();
  const toIso = kzDayStart(addDays(range.to, 1)).toISOString();
  const [asg] = await q.query<{ assigned: number; submitted: number; on_time: number; late: number }>(
    `select count(*)::int as assigned, count(s.id)::int as submitted,
            count(s.id) filter (where not s.is_late)::int as on_time, count(s.id) filter (where s.is_late)::int as late
       from assignment_recipients r join assignments a on a.id = r.assignment_id
       left join submissions s on s.assignment_id = r.assignment_id and s.user_id = r.user_id
      where r.user_id = $1 and a.due_at >= $2::timestamptz and a.due_at < $3::timestamptz and ($4::uuid is null or a.pod_id = $4)`,
    [userId, fromIso, toIso, podId],
  );
  return { assigned: asg.assigned, submitted: asg.submitted, onTime: asg.on_time, late: asg.late };
}

export async function computeProgress(q: Queryable, a: Actor, period: PeriodKey, podId?: string | null): Promise<Progress> {
  const range = periodRange(period);
  const fromIso = kzDayStart(range.from).toISOString();
  const toIso = kzDayStart(addDays(range.to, 1)).toISOString();
  const pod = podId ?? null;
  const assignments = await assignmentProgress(q, a.id, range, pod);

  const acc = await q.query<{ exam: string; correct: number; total: number }>(
    `select exam, count(*) filter (where is_correct)::int as correct, count(*)::int as total
       from attempts where user_id=$1 and answered_at >= $2::timestamptz and answered_at < $3::timestamptz group by exam order by exam`,
    [a.id, fromIso, toIso],
  );

  const [lessons] = await q.query(
    `select count(*) filter (where completion_method='player')::int as player, count(*) filter (where completion_method='manual')::int as manual
       from lesson_progress where user_id=$1 and completed_at >= $2::timestamptz and completed_at < $3::timestamptz`,
    [a.id, fromIso, toIso],
  );

  // past Pod meetings while the user was a member; missing rows are "unmarked", never "absent"
  const [att] = await q.query(
    `select count(*) filter (where coalesce(at.status,'unmarked')='present')::int as present,
            count(*) filter (where at.status='absent')::int as absent,
            count(*) filter (where at.status='excused')::int as excused,
            count(*) filter (where coalesce(at.status,'unmarked')='unmarked')::int as unmarked
       from events e left join attendance at on at.event_id = e.id and at.user_id = $1
      where e.kind='pod_meeting' and e.status='scheduled' and e.starts_at >= $2::timestamptz and e.starts_at < least($3::timestamptz, now())
        and ($4::uuid is null or e.pod_id = $4)
        and exists (select 1 from pod_memberships pm where pm.pod_id=e.pod_id and pm.user_id=$1
                     and pm.joined_at <= e.starts_at and (pm.left_at is null or pm.left_at >= e.starts_at))`,
    [a.id, fromIso, toIso, pod],
  );

  const [duels] = await q.query(
    `select count(*) filter (where winner_id=$1)::int as wins, count(*) filter (where result='draw')::int as draws,
            count(*) filter (where winner_id is not null and winner_id<>$1)::int as losses, 0::int as points
       from duel_matches where status='finished' and $1 in (player1_id,player2_id) and finished_at >= $2::timestamptz and finished_at < $3::timestamptz
        and ($4::uuid is null or (player1_id=$1 and $4=any(p1_pod_ids)) or (player2_id=$1 and $4=any(p2_pod_ids)))`,
    [a.id, fromIso, toIso, pod],
  );

  const daily = await q.query<{ d: string; answers: number; correct: number }>(
    `select kz_day::text as d, count(*)::int as answers, count(*) filter (where is_correct)::int as correct
       from attempts where user_id=$1 and kz_day between $2::date and $3::date group by kz_day`,
    [a.id, range.from, range.to],
  );
  const subs = await q.query<{ d: string; n: number }>(
    `select to_char(s.submitted_at + interval '5 hours','YYYY-MM-DD') as d, count(*)::int as n
       from submissions s join assignments a on a.id = s.assignment_id
      where s.user_id=$1 and s.submitted_at >= $2::timestamptz and s.submitted_at < $3::timestamptz and ($4::uuid is null or a.pod_id=$4)
      group by 1`,
    [a.id, fromIso, toIso, pod],
  );
  const active = await activityDays(q, a.id, fromIso, toIso);
  const streakDays = await activityDays(q, a.id, kzDayStart(addDays(range.to, -120)).toISOString(), toIso);

  const series: ProgressDay[] = [];
  for (let i = 0; i < range.days; i++) {
    const day = addDays(range.from, i);
    const dd = daily.find((x) => x.d === day);
    series.push({ day, answers: dd?.answers ?? 0, correct: dd?.correct ?? 0, submissions: subs.find((x) => x.d === day)?.n ?? 0, active: active.has(day) });
  }

  // previous period of equal length; only reported when it has data (no fake growth from a zero base)
  const prevFrom = kzDayStart(addDays(range.from, -range.days)).toISOString();
  const [prevAcc] = await q.query(
    `select count(*)::int as total, count(*) filter (where is_correct)::int as correct from attempts
      where user_id=$1 and answered_at >= $2::timestamptz and answered_at < $3::timestamptz`, [a.id, prevFrom, fromIso]);
  const [prevSub] = await q.query(
    `select count(*)::int as n from submissions s join assignments a on a.id=s.assignment_id
      where s.user_id=$1 and s.submitted_at >= $2::timestamptz and s.submitted_at < $3::timestamptz and ($4::uuid is null or a.pod_id=$4)`,
    [a.id, prevFrom, fromIso, pod]);

  const total = acc.reduce((s, r) => s + r.total, 0);
  const correct = acc.reduce((s, r) => s + r.correct, 0);
  return {
    range,
    scope: { podId: pod },
    assignments,
    accuracy: { correct, total, byExam: acc },
    activeDays: active.size,
    streak: computeStreak(streakDays, kzDayKey()),
    lessons: { player: lessons.player, manual: lessons.manual },
    attendance: att as Progress['attendance'],
    duels: duels as Progress['duels'],
    series,
    previous: prevAcc.total > 0 || prevSub.n > 0
      ? { accuracyTotal: prevAcc.total, accuracyCorrect: prevAcc.correct, submitted: prevSub.n }
      : null,
  };
}
