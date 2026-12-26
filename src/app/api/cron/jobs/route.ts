import { timingSafeEqual } from 'node:crypto';
import { env } from '@/server/env';
import { getDb } from '@/server/db/client';
import { recordCronRun, runMaintenance } from '@/server/maintenance';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(header: string | null) {
  if (!env.cronSecret || env.cronSecret.length < 16 || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${env.cronSecret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Supabase Cron (every minute, db/cron.sql) and Vercel Cron (daily backup) call this with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: Request) {
  if (!authorized(req.headers.get('authorization'))) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const result = await runMaintenance({ budgetMs: 40_000 });
  await recordCronRun(await getDb(), result.failedSteps);
  const ok = result.failedSteps.length === 0;
  return Response.json({ ok, ...result }, { status: ok ? 200 : 500, headers: { 'Cache-Control': 'no-store' } });
}
