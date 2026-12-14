import { getDb } from '@/server/db/client';
import { telegramEnabled, verifyWebhookSecret } from '@/server/integrations/telegram/config';
import { handleTelegramUpdate } from '@/server/integrations/telegram/commands';
import { sendTelegramMessage } from '@/server/integrations/telegram/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!telegramEnabled()) return Response.json({ error: 'not found' }, { status: 404 });
  if (!verifyWebhookSecret(request.headers.get('x-telegram-bot-api-secret-token'))) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 64_000) return Response.json({ error: 'too large' }, { status: 413 });
    body = JSON.parse(raw);
  } catch { return Response.json({ error: 'invalid JSON' }, { status: 400 }); }
  let reply;
  try {
    reply = await handleTelegramUpdate(await getDb(), body);
  } catch {
    return Response.json({ error: 'temporarily unavailable' }, { status: 503 });
  }
  if (reply) {
    try { await sendTelegramMessage(reply.chatId, reply.text, reply.buttons); }
    catch { console.warn('[telegram] command response not delivered'); }
  }
  return Response.json({ ok: true });
}
