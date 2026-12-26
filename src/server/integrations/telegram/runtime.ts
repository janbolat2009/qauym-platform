import 'server-only';
import { getDb, type Database } from '../../db/client';
import { processDueJobs } from '../../platform';
import { registerTelegramWebhook } from './api';
import { telegramEnabled } from './config';
import { processTelegramDeliveries } from './outbox';

let registered = false;
let registration: Promise<boolean> | null = null;
export async function ensureTelegramWebhook() {
  if (!telegramEnabled()) return false;
  if (registered) return true;
  if (!registration) registration = registerTelegramWebhook()
    .then(result => { registered = result; return result; })
    .catch(() => false).finally(() => { registration = null; });
  return registration;
}

/** Webhook, message queue and cleanup. Used by the minute run and by the timer of a long-running server. */
export async function runTelegram(db: Database, deadline: number): Promise<number> {
  if (!(await ensureTelegramWebhook())) return 0;
  const sent = await processTelegramDeliveries(db, { deadline });
  await db.query("delete from telegram_updates where received_at<now()-interval '7 days'");
  await db.query("delete from telegram_link_tokens where expires_at<now()-interval '1 day'");
  return sent;
}

const state = globalThis as typeof globalThis & { qauymTelegramTimer?: ReturnType<typeof setInterval> };
/** Long-running servers only. On Vercel the minute cron does this: a frozen timer would hold database connections. */
export function startTelegramRuntime() {
  if (process.env.VERCEL) return;
  if (!telegramEnabled() || state.qauymTelegramTimer) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const db = await getDb();
      await processDueJobs(db, 30);
      await runTelegram(db, Date.now() + 25_000);
    } catch {
      console.error('[telegram] background processing failed');
    } finally { running = false; }
  };
  state.qauymTelegramTimer = setInterval(() => void tick(), 30_000);
  state.qauymTelegramTimer.unref();
  void tick();
}
