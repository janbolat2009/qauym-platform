import 'server-only';
import type { Queryable } from '../../db/client';
import { telegramEnabled } from './config';

export const meetingKinds = new Set(['meeting_new', 'meeting_rescheduled', 'meeting_cancelled', 'meeting_reminder']);
export const eventPath = /^\/app\/calendar\/([0-9a-f-]{36})$/i;
export const lessonPath = /^\/app\/lessons\/([0-9a-f-]{36})$/i;
type Notification = { kind: string; title: string; body?: string; link?: string; dedupeKey?: string };

/** Called inside the same transaction as the notification. Telegram preferences are
 * independent of in-app notifications; no demo profile or unlinked account is queued. */
export async function enqueueTelegramNotification(q: Queryable, userId: string, n: Notification) {
  if (!telegramEnabled() || !n.link) return;
  const meeting = meetingKinds.has(n.kind) && eventPath.test(n.link);
  const lesson = n.kind === 'material_new' && lessonPath.test(n.link);
  if (!meeting && !lesson) return;
  await q.query(
    `insert into telegram_deliveries(profile_id,dedupe_key,kind,title,body,link)
       select p.id,$2,$3,$4,$5,$6 from profiles p
       join telegram_connections c on c.profile_id=p.id and c.revoked_at is null
       where p.id=$1 and not p.is_demo and p.onboarded_at is not null
         and case when $7 then p.notify_meetings and (case when $3='meeting_reminder' then p.notify_reminders else true end) else true end
       on conflict(dedupe_key) do nothing`,
    [userId, (n.dedupeKey ?? n.kind + ':' + n.link) + ':' + userId,
      n.kind, n.title.slice(0, 160), (n.body ?? '').slice(0, 300), n.link, meeting]);
}

