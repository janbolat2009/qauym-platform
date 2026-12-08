import 'server-only';
import { getDb } from './db/client';
import { processDueJobs } from './platform';
import { sweepMatches } from './domain/duels';

let lastRun = 0;

/** Runs due reminders and finalises expired duels. Idempotent; safe to call from cron and after requests. */
export async function runMaintenance() {
  const db = await getDb();
  const jobs = await processDueJobs(db, 50);
  const duels = await sweepMatches(db);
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
