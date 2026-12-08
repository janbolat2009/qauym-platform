import { timingSafeEqual } from 'node:crypto';
import { env } from '@/server/env';
import { runMaintenance } from '@/server/maintenance';

export const dynamic = 'force-dynamic';

function authorized(header: string | null) {
  if (!env.cronSecret || env.cronSecret.length < 16 || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${env.cronSecret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: Request) {
  if (!authorized(req.headers.get('authorization'))) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const result = await runMaintenance();
  return Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } });
}
