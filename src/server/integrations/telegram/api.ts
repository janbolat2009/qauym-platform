import 'server-only';
import { env } from '../../env';
import { botToken, telegramEnabled, webhookSecret } from './config';

export class TelegramApiError extends Error {
  constructor(public code: number, public retryAfter?: number) {
    super('Telegram API request failed');
  }
}

async function call<T>(method: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!telegramEnabled()) throw new TelegramApiError(403);
  let res: Response;
  try {
    res = await fetch('https://api.telegram.org/bot' + botToken() + '/' + method, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(8000), cache: 'no-store',
    });
  } catch {
    // Never log the URL or provider error, since the URL contains the bot token.
    throw new TelegramApiError(0);
  }
  const payload = await res.json().catch(() => null) as {
    ok?: boolean; result?: T; error_code?: number; parameters?: { retry_after?: number };
  } | null;
  if (!res.ok || !payload?.ok) throw new TelegramApiError(payload?.error_code ?? res.status, payload?.parameters?.retry_after);
  return payload.result as T;
}

let username = '';
export async function getBotUsername() {
  if (username) return username;
  const result = await call<{ username?: string }>('getMe');
  if (!result.username || !/^[A-Za-z0-9_]{5,32}$/.test(result.username)) throw new TelegramApiError(0);
  username = result.username;
  return username;
}

export type TelegramButton = { text: string; url: string };

export async function sendTelegramMessage(chatId: string, text: string, buttons: TelegramButton[] = []) {
  if (!/^\d+$/.test(chatId)) throw new TelegramApiError(400);
  await call('sendMessage', {
    chat_id: chatId, text: text.slice(0, 3900), link_preview_options: { is_disabled: true },
    ...(buttons.length ? { reply_markup: { inline_keyboard: buttons.map(button => [button]) } } : {}),
  });
}

export async function registerTelegramWebhook() {
  const target = env.appUrl + '/api/integrations/telegram/webhook';
  const info = await call<{ url: string }>('getWebhookInfo');
  if (info.url && info.url !== target) return false; // Do not take over another bot integration.
  await call('setWebhook', { url: target, secret_token: webhookSecret(), allowed_updates: ['message'] });
  await call('setMyCommands', { commands: [
    { command: 'start', description: 'Connect your QAUYM account' },
    { command: 'next', description: 'Next Study Pod meeting' },
    { command: 'meetings', description: 'Upcoming meetings' },
    { command: 'lessons', description: 'Study materials and recordings' },
    { command: 'settings', description: 'Telegram connection settings' },
    { command: 'create_meeting', description: 'Open mentor meeting tools' },
    { command: 'reschedule', description: 'Open mentor meeting tools' },
    { command: 'cancel_meeting', description: 'Open mentor meeting tools' },
    { command: 'help', description: 'Available commands' },
  ] });
  return true;
}
