import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { User } from '@supabase/supabase-js';
import { getDb } from '../db/client';
import { env, supabaseConfigured } from '../env';
import { loadActor, type Actor } from '../authz';
import { AppError } from '../errors';
import { supabaseServer } from '../supabase/server';

export type SessionState =
  | { status: 'anonymous' }
  | { status: 'no_profile'; authUserId: string }
  | { status: 'ok'; userId: string }
  | { status: 'not_member'; userId: string };

/** Local development only: sign in as a fixture profile of the embedded PGlite database. */
export const DEV_LOGIN_COOKIE = 'qauym_dev_user';
export const devLoginEnabled = () =>
  process.env.NODE_ENV === 'development' && process.env.QAUYM_DEV_LOGIN === 'true' && !env.databaseUrl && !process.env.VERCEL;

/** The Supabase user, verified with the Auth server (getUser), never trusted from the cookie alone. */
export const getAuthUser = cache(async (): Promise<User | null> => {
  if (!supabaseConfigured()) return null;
  try {
    const sb = await supabaseServer();
    const { data, error } = await sb.auth.getUser();
    return error ? null : data.user;
  } catch {
    return null;
  }
});

async function readSession(): Promise<SessionState> {
  const db = await getDb();
  if (devLoginEnabled()) {
    const dev = (await cookies()).get(DEV_LOGIN_COOKIE)?.value;
    if (dev && /^[0-9a-f-]{36}$/i.test(dev)) {
      const [p] = await db.query(`select id from profiles where id = $1`, [dev]);
      if (p) return { status: 'ok', userId: p.id };
    }
  }
  const user = await getAuthUser();
  if (!user) return { status: 'anonymous' };
  const [p] = await db.query(
    `select id, discord_membership from profiles where auth_user_id = $1 and not is_demo`, [user.id]);
  if (!p) return { status: 'no_profile', authUserId: user.id };
  if (env.discord.requireMembership && p.discord_membership !== 'member') return { status: 'not_member', userId: p.id };
  return { status: 'ok', userId: p.id };
}

export const getSession = cache(readSession);

export const getActor = cache(async (): Promise<Actor | null> => {
  const s = await getSession();
  if (s.status !== 'ok') return null;
  return loadActor(await getDb(), s.userId);
});

/** Page guard: every /app page goes through here. */
export async function requireActor(opts: { allowNotOnboarded?: boolean } = {}): Promise<Actor> {
  const s = await getSession();
  if (s.status === 'anonymous') redirect('/login');
  if (s.status === 'no_profile') redirect('/auth/complete');
  if (s.status === 'not_member') redirect('/join');
  const actor = await getActor();
  if (!actor) redirect('/login');
  if (!actor.onboarded && !opts.allowNotOnboarded) redirect('/onboarding');
  return actor;
}

/** Server-action guard: throws instead of redirecting. */
export async function actionActor(): Promise<Actor> {
  const s = await getSession();
  if (s.status !== 'ok') throw new AppError('UNAUTHENTICATED', 'Сессия истекла. Войдите снова — введённые данные не сохранены.');
  const actor = await getActor();
  if (!actor) throw new AppError('UNAUTHENTICATED', 'Сессия истекла. Войдите снова.');
  return actor;
}

export async function destroySession() {
  const store = await cookies();
  store.delete(DEV_LOGIN_COOKIE);
  if (!supabaseConfigured()) return;
  try {
    const sb = await supabaseServer();
    await sb.auth.signOut();
  } catch {
    // The cookies are cleared by signOut; a network error leaves only an already-invalid token.
  }
}
