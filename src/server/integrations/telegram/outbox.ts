import 'server-only';
import { env } from '../../env';
import type { Database } from '../../db/client';
import { loadActor } from '../../authz';
import { getEvent } from '../../domain/events';
import { getLesson } from '../../domain/lessons';
import { AppError } from '../../errors';
import { formatDateTime } from '@/lib/time';
import { sendTelegramMessage, TelegramApiError, type TelegramButton } from './api';
import { telegramEnabled } from './config';

import { meetingKinds, eventPath, lessonPath } from './queue';

type Delivery = { id: string; profile_id: string; kind: string; title: string; body: string; link: string; attempts: number };

/** Validate current visibility immediately before a message is sent. */
async function deliveryMessage(db: Database, job: Delivery): Promise<{ chatId: string; text: string; buttons: TelegramButton[] } | null> {
  const [connection] = await db.query<{ chat_id: string }>(
    `select c.chat_id from telegram_connections c join profiles p on p.id=c.profile_id
       where c.profile_id=$1 and c.revoked_at is null and not p.is_demo and p.onboarded_at is not null
         and (not $2 or (p.notify_meetings and ($3 <> 'meeting_reminder' or p.notify_reminders)))`,
    [job.profile_id, meetingKinds.has(job.kind), job.kind]);
  if (!connection) return null;
  const actor = await loadActor(db, job.profile_id);
  if (!actor || actor.isDemo || !actor.onboarded) return null;
  try {
    const eventId = eventPath.exec(job.link)?.[1];
    if (eventId && meetingKinds.has(job.kind)) {
      const { event } = await getEvent(db, actor, eventId);
      if (job.kind === 'meeting_cancelled' ? event.status !== 'cancelled' : event.status !== 'scheduled') return null;
      if (job.kind === 'meeting_reminder' && new Date(event.starts_at) <= new Date()) return null;
      // The join button goes through the site, which checks access again. The call link itself is never sent.
      const join = job.kind === 'meeting_reminder' && event.meeting_url;
      return {
        chatId: connection.chat_id, text: job.title + '\n' + formatDateTime(event.starts_at),
        buttons: [
          ...(join ? [{ text: 'Подключиться', url: `${env.appUrl}${job.link}/join` }] : []),
          { text: 'Открыть на сайте', url: env.appUrl + job.link },
        ],
      };
    }
    const lessonId = lessonPath.exec(job.link)?.[1];
    if (lessonId && job.kind === 'material_new') {
      const { lesson } = await getLesson(db, actor, lessonId);
      return { chatId: connection.chat_id, text: 'New material: ' + lesson.title, buttons: [{ text: 'Open lesson', url: env.appUrl + job.link }] };
    }
  } catch (error) {
    if (error instanceof AppError) return null;
    throw error;
  }
  return null;
}

const BATCH = 12;

/** Sends the queue in batches until it is empty, time runs out or Telegram asks to slow down. */
export async function processTelegramDeliveries(db: Database, opts: { deadline?: number } = {}): Promise<number> {
  if (!telegramEnabled()) return 0;
  const deadline = opts.deadline ?? Date.now() + 25_000;
  // A send interrupted by process shutdown is ambiguous; do not send it again blindly.
  await db.query("update telegram_deliveries set status='uncertain' where status='sending' and locked_at<now()-interval '5 minutes'");
  let sent = 0;
  while (Date.now() < deadline) {
    const claimed = await db.tx(q => q.query<Delivery>(
      `update telegram_deliveries set status='sending',locked_at=now(),attempts=attempts+1
         where id in(select id from telegram_deliveries where status='pending' and run_at<=now()
           order by run_at limit $1 for update skip locked) returning *`, [BATCH]));
    for (const [index, job] of claimed.entries()) {
      if (Date.now() >= deadline) {
        await release(db, claimed.slice(index));
        return sent;
      }
      const outcome = await deliver(db, job);
      if (outcome === 'sent') sent++;
      if (outcome === 'limited') {
        await release(db, claimed.slice(index + 1));
        return sent;
      }
    }
    if (claimed.length < BATCH) break;
  }
  return sent;
}

/** Messages that were claimed but never attempted go back to the queue. */
async function release(db: Database, jobs: Delivery[]) {
  if (!jobs.length) return;
  await db.query("update telegram_deliveries set status='pending',locked_at=null,attempts=attempts-1 where id=any($1::uuid[]) and status='sending'",
    [jobs.map(job => job.id)]);
}

async function deliver(db: Database, job: Delivery): Promise<'sent' | 'skipped' | 'limited'> {
  let sending = false;
  try {
    const msg = await deliveryMessage(db, job);
    if (!msg) {
      await db.query("update telegram_deliveries set status='cancelled' where id=$1", [job.id]);
      return 'skipped';
    }
    sending = true;
    await sendTelegramMessage(msg.chatId, msg.text, msg.buttons);
    await db.query("update telegram_deliveries set status='sent',sent_at=now() where id=$1", [job.id]);
    return 'sent';
  } catch (err) {
    const limited = err instanceof TelegramApiError && err.code === 429;
    if (!sending || limited) {
      const seconds = err instanceof TelegramApiError ? Math.max(1, Math.min(err.retryAfter ?? 30, 3600)) : 30;
      await db.query("update telegram_deliveries set status=$2,run_at=now()+make_interval(secs=>$3) where id=$1",
        [job.id, job.attempts < 5 ? 'pending' : 'failed', seconds]);
    } else {
      const failed = err instanceof TelegramApiError && err.code >= 400 && err.code < 500;
      await db.query('update telegram_deliveries set status=$2 where id=$1', [job.id, failed ? 'failed' : 'uncertain']);
    }
    return limited ? 'limited' : 'skipped';
  }
}
