import 'server-only';
import { getDb, type Database } from './db/client';
import { processDueJobs } from './platform';
import { kzDayKey } from '@/lib/time';
import { sweepMatches } from './domain/duels';
import { ensureSeriesOccurrences } from './domain/meeting-series';
import { runTelegram } from './integrations/telegram/runtime';

let lastRun = 0;

/**
 * Weekly meetings, due reminders, Telegram messages, expired duels and the daily practice notice. Idempotent; safe to
 * call from cron and after requests. The steps are independent: one failure does not stop the others.
 */
export async function runMaintenance({ budgetMs = 8_000 }: { budgetMs?: number } = {}) {
  const deadline = Date.now() + budgetMs;
  const db = await getDb();
  const failedSteps: string[] = [];
  const step = async <T>(name: string, run: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await run();
    } catch (e) {
      console.error(`[maintenance] ${name} failed:`, (e as Error)?.name);
      failedSteps.push(name);
      return fallback;
    }
  };
  await step('series', () => db.tx((q) => ensureSeriesOccurrences(q)), 0);
  const jobs = await step('jobs', () => processDueJobs(db, 50), { done: 0, failed: 0 });
  const telegramSent = await step('telegram', () => runTelegram(db, deadline), 0);
  const duelsFinalized = await step('duels', () => sweepMatches(db), 0);
  await step('daily', () => notifyDailyPractice(db), undefined);
  return { ...jobs, telegramSent, duelsFinalized, failedSteps };
}

async function notifyDailyPractice(db: Database) {
  const today = kzDayKey();
  await db.query(`insert into notifications(user_id,kind,title,link,dedupe_key)
    select p.id,'daily_practice','Практика на сегодня','/app/practice','daily:'||$1::text||':'||p.id::text
      from profiles p where p.notify_daily and p.notify_inapp and p.onboarded_at is not null
      and exists(select 1 from daily_question_schedule d where d.publish_date=$1::date and d.exam=any(p.exam_tracks))
      on conflict(dedupe_key) do nothing`, [today]);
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

// ───────────── Scheduler health ─────────────
const CRON_FRESH_MS = 5 * 60_000;

/** Only the protected cron route records this, so the admin page shows the scheduler itself. */
export async function recordCronRun(db: Database, failedSteps: string[]) {
  await db.query(
    `insert into system_heartbeats(key,last_run_at,failed_steps) values('cron',now(),$1::text[])
     on conflict(key) do update set last_run_at=excluded.last_run_at,failed_steps=excluded.failed_steps`, [failedSteps]);
}

export async function cronStatus(db: Database): Promise<{ lastRunAt: Date | null; fresh: boolean; failedSteps: string[] }> {
  const [row] = await db.query("select last_run_at,failed_steps from system_heartbeats where key='cron'");
  if (!row) return { lastRunAt: null, fresh: false, failedSteps: [] };
  const lastRunAt = new Date(row.last_run_at);
  return { lastRunAt, fresh: Date.now() - lastRunAt.getTime() < CRON_FRESH_MS, failedSteps: row.failed_steps };
}
