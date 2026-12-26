import type { Database, Queryable } from './db/client';
import { AppError } from './errors';
import { enqueueTelegramNotification } from './integrations/telegram/queue';
import { formatDateTime, kzDayKey } from '@/lib/time';

// ───────────── Audit log ─────────────
export async function audit(
  q: Queryable,
  actorId: string | null,
  action: string,
  target: { type?: string; id?: string } = {},
  metadata: Record<string, unknown> = {},
) {
  await q.query(
    `insert into audit_logs (actor_id, action, target_type, target_id, metadata) values ($1,$2,$3,$4,$5::jsonb)`,
    [actorId, action, target.type ?? null, target.id ?? null, JSON.stringify(metadata)],
  );
}

// ───────────── In-app notifications ─────────────
export interface NotificationInput {
  kind: string;
  title: string;
  body?: string;
  link?: string;
  /** Per-recipient idempotency: the same key never creates a second notification. */
  dedupeKey?: string;
}

export async function notify(q: Queryable, userIds: string[], n: NotificationInput) {
  const unique = [...new Set(userIds)];
  for (const uid of unique) {
    await q.query(
      `insert into notifications (user_id, kind, title, body, link, dedupe_key)
       select $1,$2,$3,$4,$5,$6 from profiles where id=$1 and notify_inapp and
         case when $2='meeting_reminder' then notify_meetings
              when $2='assignment_reminder' then notify_deadlines
              when $2='assignment_new' then notify_assignments
              when $2='announcement' then notify_announcements
              when $2='daily_practice' then notify_daily
              else true end
       on conflict (dedupe_key) do nothing`,
      [uid, n.kind, n.title, n.body ?? '', n.link ?? null, n.dedupeKey ? `${n.dedupeKey}:${uid}` : null],
    );
    await enqueueTelegramNotification(q, uid, n);
  }
}

// ───────────── Rate limiting (fixed window, stored in the DB) ─────────────
export async function rateLimit(q: Queryable, bucket: string, userId: string, limit: number, windowSec: number) {
  const [r] = await q.query<{ hits: number }>(
    `insert into rate_limits (bucket, user_id, window_start, hits)
     values ($1, $2, to_timestamp(floor(extract(epoch from now()) / $3) * $3), 1)
     on conflict (bucket, user_id, window_start) do update set hits = rate_limits.hits + 1
     returning hits`,
    [bucket, userId, windowSec],
  );
  if (r.hits > limit) throw new AppError('RATE_LIMITED', 'Слишком много запросов. Подождите немного и повторите.');
}

// ───────────── Durable job queue ─────────────
export async function scheduleJob(
  q: Queryable,
  job: { kind: string; runAt: Date; key: string; refType?: string; refId?: string; payload?: Record<string, unknown> },
) {
  await q.query(
    `insert into scheduled_jobs (kind, run_at, idempotency_key, ref_type, ref_id, payload)
     values ($1, $2::timestamptz, $3, $4, $5, $6::jsonb)
     on conflict (idempotency_key) do update
       set run_at = excluded.run_at, status = 'pending', attempts = 0, last_error = null
       where scheduled_jobs.status in ('pending','cancelled')`,
    [job.kind, job.runAt.toISOString(), job.key, job.refType ?? null, job.refId ?? null, JSON.stringify(job.payload ?? {})],
  );
}

export async function cancelJobs(q: Queryable, refType: string, refId: string) {
  await q.query(
    `update scheduled_jobs set status = 'cancelled', completed_at = now()
      where ref_type = $1 and ref_id = $2 and status in ('pending','running')`,
    [refType, refId],
  );
}

// ───────────── Meeting reminders ─────────────
/** Minutes before the start: a day, an hour, ten minutes. */
export const REMINDER_OFFSETS = [1440, 60, 10] as const;

/** Queues every reminder that still lies ahead. Call in the transaction that creates the meeting. */
export async function scheduleMeetingReminders(q: Queryable, ev: { id: string; starts_at: Date | string }) {
  const start = new Date(ev.starts_at).getTime();
  for (const minutesBefore of REMINDER_OFFSETS) {
    const runAt = new Date(start - minutesBefore * 60_000);
    if (runAt.getTime() <= Date.now()) continue;
    await scheduleJob(q, {
      kind: 'meeting_reminder', runAt, key: `meeting_reminder:${ev.id}:${minutesBefore}`,
      refType: 'event', refId: ev.id, payload: { minutesBefore },
    });
  }
}

type JobRow = { id: string; kind: string; ref_id: string | null; payload: Record<string, unknown>; attempts: number; max_attempts: number };

/** Current Pod members and mentor, the department team, the core team and registered people, except those who declined. */
export async function eventAudience(q: Queryable, eventId: string): Promise<string[]> {
  const rows = await q.query<{ user_id: string }>(
    `select people.user_id from (
     select pm.user_id from events e join pod_memberships pm on pm.pod_id = e.pod_id and pm.left_at is null
       where e.id = $1 and e.audience = 'pod'
     union select ma.mentor_id from events e join mentor_assignments ma on ma.pod_id = e.pod_id and ma.ended_at is null
       where e.id = $1 and e.audience = 'pod'
     union select dm.user_id from events e join department_memberships dm on dm.department_id = e.department_id and dm.ended_at is null
       where e.id = $1 and e.audience = 'department'
     union select dm.user_id from events e join department_memberships dm on dm.role = 'head' and dm.ended_at is null
       join departments d on d.id = dm.department_id and d.archived_at is null
       where e.id = $1 and e.audience = 'core'
     union select o.user_id from events e join organization_role_assignments o
       on o.role in ('ceo', 'chief_of_staff') and o.revoked_at is null
       where e.id = $1 and e.audience = 'core'
     union select r.user_id from event_registrations r where r.event_id = $1 and r.status = 'going'
     ) people
     where not exists (select 1 from event_registrations n
       where n.event_id = $1 and n.user_id = people.user_id and n.status = 'not_going')`,
    [eventId],
  );
  return rows.map((r) => r.user_id);
}

const HANDLERS: Record<string, (q: Queryable, job: JobRow) => Promise<'done' | 'cancelled'>> = {
  async personal_reminder(q,job) {
    const [e]=await q.query('select e.*,p.notify_reminders from personal_events e join profiles p on p.id=e.user_id where e.id=$1',[job.ref_id]);
    if(!e||!e.reminder_at||new Date(e.reminder_at)>new Date()||!e.notify_reminders) return 'cancelled';
    await notify(q,[e.user_id],{kind:'personal_reminder',title:e.title,body:e.description,link:'/app/calendar/personal?event='+e.id,dedupeKey:'personal:'+e.id+':'+new Date(e.reminder_at).toISOString()});
    return 'done';
  },
  async meeting_reminder(q, job) {
    const [e] = await q.query(`select id, title, status, starts_at from events where id = $1`, [job.ref_id]);
    if (!e || e.status !== 'scheduled' || new Date(e.starts_at) < new Date()) return 'cancelled';
    // Jobs created before 0017 carry no offset: they are the former one-hour reminder.
    const offset = typeof job.payload?.minutesBefore === 'number' ? job.payload.minutesBefore : null;
    const left = (new Date(e.starts_at).getTime() - Date.now()) / 60_000;
    // After a delayed run the next, more precise reminder is already due: skip the outdated one.
    const next = offset === null ? undefined : REMINDER_OFFSETS.find((m) => m < offset);
    if (next !== undefined && left <= next) return 'cancelled';
    const minutes = Math.max(1, Math.min(offset ?? 60, Math.ceil(left)));
    const when = offset === 1440
      ? `${kzDayKey(e.starts_at) === kzDayKey() ? 'Сегодня' : 'Завтра'} встреча`
      : `Встреча через ${minutes === 60 ? 'час' : `${minutes} мин`}`;
    const users = await q.query<{ id: string }>(
      `select id from profiles where id = any($1::uuid[]) and notify_reminders`, [await eventAudience(q, e.id)]);
    await notify(q, users.map((u) => u.id), {
      kind: 'meeting_reminder',
      title: `${when}: ${e.title}`,
      body: `${formatDateTime(e.starts_at)} (Астана)`,
      link: `/app/calendar/${e.id}`,
      dedupeKey: `meeting_reminder:${e.id}:${new Date(e.starts_at).toISOString()}${offset === null ? '' : `:${offset}`}`,
    });
    return 'done';
  },
  async assignment_reminder(q, job) {
    const [a] = await q.query(`select id, title, status, due_at from assignments where id = $1`, [job.ref_id]);
    if (!a || a.status !== 'open' || new Date(a.due_at) < new Date()) return 'cancelled';
    const users = await q.query<{ user_id: string }>(
      `select r.user_id from assignment_recipients r join profiles p on p.id = r.user_id
        where r.assignment_id = $1 and p.notify_reminders
          and not exists (select 1 from submissions s where s.assignment_id = r.assignment_id and s.user_id = r.user_id)`,
      [a.id]);
    await notify(q, users.map((u) => u.user_id), {
      kind: 'assignment_reminder',
      title: `Срок сдачи завтра: ${a.title}`,
      link: `/app/assignments/${a.id}`,
      dedupeKey: `assignment_reminder:${a.id}:${new Date(a.due_at).toISOString()}`,
    });
    return 'done';
  },
};

/**
 * Processes due jobs. Safe to call concurrently (SKIP LOCKED) and repeatedly
 * (idempotent notifications). Triggered by Vercel Cron and opportunistically
 * after page requests — there is no long-running worker.
 */
export async function processDueJobs(db: Database, limit = 20): Promise<{ done: number; failed: number }> {
  const claimed = await db.tx((q) =>
    q.query<JobRow>(
      `update scheduled_jobs set status = 'running', locked_at = now(), attempts = attempts + 1
        where id in (select id from scheduled_jobs
                      where (status = 'pending' and run_at <= now())
                         or (status = 'running' and locked_at < now() - interval '10 minutes')
                      order by run_at limit $1 for update skip locked)
        returning id, kind, ref_id, payload, attempts, max_attempts`,
      [limit],
    ),
  );
  let done = 0;
  let failed = 0;
  for (const job of claimed) {
    try {
      const handler = HANDLERS[job.kind];
      const outcome = handler ? await db.tx((q) => handler(q, job)) : 'cancelled';
      await db.query(`update scheduled_jobs set status = $2, completed_at = now() where id = $1`, [job.id, outcome]);
      done++;
    } catch (e) {
      failed++;
      const final = job.attempts >= job.max_attempts;
      await db.query(
        `update scheduled_jobs set status = $2, last_error = $3,
                run_at = now() + make_interval(mins => power(2, $4)::int) where id = $1`,
        [job.id, final ? 'failed' : 'pending', String((e as Error).message).slice(0, 500), Math.min(job.attempts, 6)],
      );
    }
  }
  return { done, failed };
}
