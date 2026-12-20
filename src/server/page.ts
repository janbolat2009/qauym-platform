import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { languageOf } from '@/lib/interface-language';
import { notFound } from 'next/navigation';
import { requireActor } from './auth/session';
import { getDb } from './db/client';
import { AppError } from './errors';

export const requestLanguage = cache(async () => languageOf((await cookies()).get('kaum_language')?.value));

/** Page context: authenticated, onboarded actor + database. */
export async function pageCtx() {
  const actor = await requireActor();
  const db = await getDb();
  return { actor, db };
}

/** Turns domain NOT_FOUND/FORBIDDEN into a 404 (no information leak about other people's records). */
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof AppError && (e.code === 'NOT_FOUND' || e.code === 'FORBIDDEN' || e.code === 'VALIDATION')) notFound();
    throw e;
  }
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** Staff page context: 404 (not 403) when the actor lacks the capability, so staff areas are not discoverable. */
export async function staffCtx(check: (a: import('./authz').Actor) => boolean) {
  const ctx = await pageCtx();
  if (!check(ctx.actor)) notFound();
  return ctx;
}
