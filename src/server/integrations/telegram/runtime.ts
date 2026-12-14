import 'server-only';
import { getDb } from '../../db/client';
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

const state = globalThis as typeof globalThis & { qauymTelegramTimer?: ReturnType<typeof setInterval> };
export function startTelegramRuntime() {
  if (!telegramEnabled() || state.qauymTelegramTimer) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      if (!(await ensureTelegramWebhook())) return;
      const db = await getDb();
      await processDueJobs(db, 30);
      await processTelegramDeliveries(db);
      await db.query("delete from telegram_updates where received_at<now()-interval '7 days'");
      await db.query("delete from telegram_link_tokens where expires_at<now()-interval '1 day'");
    } catch {
      console.error('[telegram] background processing failed');
    } finally { running = false; }
  };
  state.qauymTelegramTimer = setInterval(() => void tick(), 30_000);
  state.qauymTelegramTimer.unref();
  void tick();
}
