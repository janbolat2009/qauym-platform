import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../env';

export function normalizeBotToken(value: string | undefined) {
  const raw = (value ?? '').trim();
  const token = raw.startsWith('https://api.telegram.org/bot')
    ? raw.slice('https://api.telegram.org/bot'.length).replace(/\/$/, '')
    : raw;
  return /^\d+:[A-Za-z0-9_-]{20,}$/.test(token) ? token : '';
}

export function productionTelegramEnabled(input: {
  nodeEnv?: string; enabled?: string; demoMode: boolean; databaseUrl?: string;
  appUrl: string; sessionSecret: string; token: string;
}) {
  return input.nodeEnv === 'production' && input.enabled === 'true' && !input.demoMode
    && Boolean(input.databaseUrl && input.token && input.appUrl.startsWith('https://'))
    && input.sessionSecret.length >= 32;
}

export const botToken = () => normalizeBotToken(process.env.TELEGRAM_BOT_API || process.env.TELEGRAM_BOT_TOKEN);
export const telegramEnabled = () => productionTelegramEnabled({
  nodeEnv: process.env.NODE_ENV, enabled: process.env.TELEGRAM_INTEGRATION_ENABLED,
  demoMode: env.demoMode, databaseUrl: env.databaseUrl, appUrl: env.appUrl,
  sessionSecret: env.sessionSecret, token: botToken(),
});

export const webhookSecret = () => createHmac('sha256', env.sessionSecret)
  .update('qauym-telegram-webhook:v1').digest('base64url');

export function verifyWebhookSecret(value: string | null) {
  if (!telegramEnabled() || !value) return false;
  const actual = Buffer.from(value);
  const expected = Buffer.from(webhookSecret());
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
