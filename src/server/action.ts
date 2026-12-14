import 'server-only';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb, type Database, type Queryable } from './db/client';
import { actionActor } from './auth/session';
import type { Actor } from './authz';
import { AppError } from './errors';

export type ActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
  data?: Record<string, unknown>;
  /** changes on every response so clients can react to repeated identical results */
  at: number;
} | null;

export interface ActionCtx {
  db: Database;
  q: Queryable;
  actor: Actor;
}

interface ActOptions<T> {
  revalidate?: string | string[];
  revalidatePages?: string | string[];
  success?: string | ((r: T) => string);
  redirectTo?: (r: T) => string | null;
  data?: (r: T) => Record<string, unknown>;
}

/**
 * Every mutation goes through here: authenticated actor, one transaction,
 * safe user-facing errors (AppError) and generic text for everything else.
 */
export async function act<T>(fn: (c: ActionCtx) => Promise<T>, opts: ActOptions<T> = {}): Promise<ActionResult> {
  let result: T;
  try {
    const actor = await actionActor();
    const db = await getDb();
    result = await db.tx((q) => fn({ db, q, actor }));
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message, at: Date.now() };
    console.error('[action] unexpected error', e);
    return { ok: false, error: 'Что-то пошло не так. Попробуйте ещё раз — данные не потеряны.', at: Date.now() };
  }
  for (const p of new Set([opts.revalidate ?? []].flat())) revalidatePath(p, 'layout');
  for (const p of new Set([opts.revalidatePages ?? []].flat())) revalidatePath(p);
  const to = opts.redirectTo?.(result);
  if (to) redirect(to);
  const message = typeof opts.success === 'function' ? opts.success(result) : opts.success;
  return { ok: true, message, data: opts.data?.(result), at: Date.now() };
}

// FormData helpers
export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === 'string' ? v : '';
};
export const opt = (fd: FormData, k: string) => str(fd, k).trim() || undefined;
export const bool = (fd: FormData, k: string) => ['on', 'true', '1'].includes(str(fd, k));
export const num = (fd: FormData, k: string) => {
  const n = Number(str(fd, k));
  return Number.isFinite(n) ? n : NaN;
};
