import 'server-only';
import { z } from 'zod';
import { env } from '../../env';
import type { Database, Queryable } from '../../db/client';
import { loadActor, type Actor } from '../../authz';
import { calendarItems } from '../../domain/events';
import { listLessons } from '../../domain/lessons';
import { formatDateTime } from '@/lib/time';
import { claimTelegramLink } from './link';
import type { TelegramButton } from './api';

const integerId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const updateSchema = z.object({
  update_id: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  message: z.object({
    from: z.object({ id: integerId, username: z.string().max(64).optional(), is_bot: z.boolean().optional() }),
    chat: z.object({ id: integerId, type: z.literal('private') }),
    text: z.string().max(4096),
  }),
});
export type CommandReply = { chatId: string; text: string; buttons: TelegramButton[] };
const button = (text: string, path: string): TelegramButton => ({ text, url: env.appUrl + path });
const help = 'QAUYM Study Pod\n/start — link your account\n/next — next meeting\n/meetings — upcoming meetings\n/lessons — published recordings\n/settings — your connection\n/help — commands';

async function connectedActor(q: Queryable, userId: string, chatId: string): Promise<Actor | null> {
  const [link] = await q.query(
    'select profile_id from telegram_connections where telegram_user_id=$1 and chat_id=$2 and revoked_at is null', [userId, chatId]);
  if (!link) return null;
  const actor = await loadActor(q, link.profile_id);
  return actor && !actor.isDemo && actor.onboarded ? actor : null;
}

/** Deduplicate before processing, accept only private chats, and use live Pod memberships. */
export async function handleTelegramUpdate(db: Database, body: unknown): Promise<CommandReply | null> {
  const input = updateSchema.safeParse(body);
  if (!input.success) return null;
  const { message, update_id } = input.data;
  if (message.from.is_bot || message.from.id !== message.chat.id) return null;
  const chatId = String(message.chat.id);
  const [rawCommand, arg] = message.text.trim().split(/\s+/, 2);
  const command = rawCommand.toLowerCase().split('@')[0];
  if (!command.startsWith('/')) return null;
  return db.tx(async q => {
    const [inserted] = await q.query('insert into telegram_updates(update_id) values($1) on conflict do nothing returning update_id', [update_id]);
    if (!inserted) return null;
    const reply = (text: string, buttons: TelegramButton[] = []): CommandReply => ({ chatId, text, buttons });
    if (command === '/start' && arg) {
      const ok = await claimTelegramLink(q, arg, String(message.from.id), chatId, message.from.username);
      return reply(ok ? 'Telegram account found. Return to QAUYM settings and confirm the connection.' : 'This link is invalid or expired. Create a new link on QAUYM.',
        [button('QAUYM settings', '/app/settings')]);
    }
    const actor = await connectedActor(q, String(message.from.id), chatId);
    if (!actor) return reply('Connect your QAUYM account from the website settings first.', [button('Connect Telegram', '/app/settings')]);
    if (command === '/start' || command === '/help') return reply(help, [button('Open QAUYM', '/app')]);
    if (command === '/settings') return reply('Manage or disconnect your Telegram account in QAUYM settings.', [button('Settings', '/app/settings')]);
    if (command === '/lessons') {
      const lessons = (await listLessons(q, actor, { kind: 'recording' })).slice(0, 5);
      return reply(lessons.length ? 'Recent recordings available to you:\n' + lessons.map(l => '• ' + l.title).join('\n') : 'No published recordings are available yet.',
        [button('Open recordings', '/app/lessons')]);
    }
    if (command === '/next' || command === '/meetings') {
      const now = new Date();
      const items = (await calendarItems(q, actor, { from: now, to: new Date(now.getTime() + 30 * 86400_000), kinds: ['pod_meeting'] }))
        .filter(e => e.status === 'scheduled' && new Date(e.startsAt) >= now).slice(0, command === '/next' ? 1 : 5);
      if (!items.length) return reply('No upcoming Study Pod meetings.', [button('Open calendar', '/app/calendar')]);
      const text = items.map(e => `• ${e.title}\n${e.meta ?? 'Study Pod'} · ${formatDateTime(e.startsAt)}`).join('\n\n');
      return reply('Upcoming meetings\n\n' + text, items.map(e => button(e.title.slice(0, 45), e.href)));
    }
    // Scheduling stays in the website: existing role checks and manual Meet links apply.
    if (command === '/create_meeting' || command === '/reschedule' || command === '/cancel_meeting') {
      if (!actor.mentorPodIds.length && !actor.orgRoles.includes('operations_admin')) return reply('Only assigned mentors and Operations can manage meetings.');
      return reply('Open the platform to manage your meetings. Add a valid Google Meet link manually.', [button('Manage meetings', actor.orgRoles.includes('operations_admin') ? '/app/ops/schedule' : '/app/mentor')]);
    }
    return reply(help);
  });
}
