'use server';

import { act, str, type ActionResult } from '@/server/action';
import { forbidden } from '@/server/errors';
import { telegramEnabled } from '@/server/integrations/telegram/config';
import { getBotUsername } from '@/server/integrations/telegram/api';
import { createTelegramLink, confirmTelegramLink, unlinkTelegram } from '@/server/integrations/telegram/link';
import { ensureTelegramWebhook } from '@/server/integrations/telegram/runtime';

const requireIntegration = () => { if (!telegramEnabled()) throw forbidden('Telegram is not available in this environment.'); };

export async function startTelegramLinkAction(_prev: ActionResult, _fd: FormData): Promise<ActionResult> {
  const result = await act(async ({ q, actor }) => {
    requireIntegration();
    return createTelegramLink(q, actor);
  }, { data: token => ({ token }) });
  if (!result?.ok || typeof result.data?.token !== 'string') return result;
  try {
    if (!(await ensureTelegramWebhook())) throw new Error('Webhook unavailable');
    const username = await getBotUsername();
    return { ok: true, at: Date.now(), data: { url: 'https://t.me/' + username + '?start=' + result.data.token } };
  } catch {
    return { ok: false, at: Date.now(), error: 'Telegram connection is temporarily unavailable. Try again later.' };
  }
}

export async function confirmTelegramLinkAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  return act(async ({ q, actor }) => {
    requireIntegration();
    await confirmTelegramLink(q, actor, str(fd, 'id'));
  }, { success: 'Telegram connected.', revalidatePages: '/app/settings' });
}

export async function unlinkTelegramAction(_prev: ActionResult, _fd: FormData): Promise<ActionResult> {
  return act(async ({ q, actor }) => {
    requireIntegration();
    await unlinkTelegram(q, actor);
  }, { success: 'Telegram disconnected.', revalidatePages: '/app/settings' });
}
