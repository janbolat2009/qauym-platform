import 'server-only';
import { getDb } from './db/client';
import { processDueJobs } from './platform';
import { kzDayKey } from '@/lib/time';
import { sweepMatches } from './domain/duels';

let lastRun = 0;

/** Runs due reminders and finalises expired duels. Idempotent; safe to call from cron and after requests. */
export async function runMaintenance() {
  const db = await getDb();
  const jobs = await processDueJobs(db, 50);
  const duels = await sweepMatches(db);
  const today=kzDayKey();
  await db.query(`insert into notifications(user_id,kind,title,link,dedupe_key)
    select p.id,'daily_practice','Практика на сегодня','/app/practice','daily:'||$1::text||':'||p.id::text
      from profiles p where p.notify_daily and p.notify_inapp and p.onboarded_at is not null
      and exists(select 1 from daily_question_schedule d where d.publish_date=$1::date and d.exam=any(p.exam_tracks))
      on conflict(dedupe_key) do nothing`,[today]);
  return { ...jobs, duelsFinalized: duels };
}

/** Opportunistic run after a page render, at most once a minute per server instance. Never throws. */
export async function maybeRunMaintenance() {
  if (Date.now() - lastRun < 60_000) return;
  lastRun = Date.now();
  try {
    await runMaintenance();
  } catch (e) {
    console.error('[maintenance] failed:', (e as Error)?.name);
  }
}
