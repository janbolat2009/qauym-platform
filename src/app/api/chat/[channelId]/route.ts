import type { NextRequest } from 'next/server';
import { getActor, getSession } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { messagesSince } from '@/server/domain/community';
import { AppError } from '@/server/errors';

export const dynamic = 'force-dynamic';

/** Polling endpoint for new chat messages. Session + channel access are checked on every call. */
export async function GET(req: NextRequest, ctx: RouteContext<'/api/chat/[channelId]'>) {
  const { channelId } = await ctx.params;
  const s = await getSession();
  if (s.status !== 'ok') return Response.json({ error: 'unauthorized' }, { status: 401 });
  const actor = await getActor();
  if (!actor) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const after = req.nextUrl.searchParams.get('after') ?? new Date(Date.now() - 60_000).toISOString();
  if (Number.isNaN(Date.parse(after)) || !/^[0-9a-f-]{36}$/i.test(channelId)) return Response.json({ error: 'bad_request' }, { status: 400 });
  try {
    const db = await getDb();
    const messages = await messagesSince(db, actor, channelId, after);
    return Response.json({ messages }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.message }, { status: 403 });
    console.error('[chat] poll failed', (e as Error)?.name);
    return Response.json({ error: 'server_error' }, { status: 500 });
  }
}
