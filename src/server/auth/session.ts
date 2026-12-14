import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getDb, type Queryable, type Row } from '../db/client';
import { env } from '../env';
import { loadActor, type Actor } from '../authz';
import { AppError } from '../errors';
import { checkGuildMembership, decryptSecret, encryptSecret, refreshTokens } from './discord';

export const SESSION_COOKIE = 'qauym_session';
const SESSION_DAYS = 30;

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

export async function createSession(
  q: Queryable,
  userId: string,
  opts: { isDemo?: boolean; membership: 'member' | 'not_member' | 'error'; provider?:'discord'|'google' },
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await q.query(
    `insert into sessions (id, user_id, expires_at, membership_status, membership_checked_at, membership_confirmed_at, is_demo,auth_provider)
     values ($1, $2, now() + make_interval(days => $3), $4, now(), case when $4 = 'member' then now() end, $5,$6)`,
    [hashToken(token), userId, SESSION_DAYS, opts.membership, Boolean(opts.isDemo),opts.provider??'discord'],
  );
  return token;
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.appUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 86400,
  });
}

export type SessionState =
  | { status: 'anonymous' }
  | { status: 'ok'; userId: string; sessionId: string; stale: boolean }
  | { status: 'not_member'; userId: string; sessionId: string }
  | { status: 'check_failed'; userId: string; sessionId: string };

async function userAccessToken(q: Queryable, userId: string): Promise<string | undefined> {
  const [t] = await q.query(`select * from discord_tokens where user_id = $1`, [userId]);
  if (!t?.access_token_enc) return undefined;
  const expiresSoon = t.expires_at && new Date(t.expires_at).getTime() < Date.now() + 60_000;
  if (!expiresSoon) return decryptSecret(t.access_token_enc) ?? undefined;
  const refresh = t.refresh_token_enc ? decryptSecret(t.refresh_token_enc) : null;
  if (!refresh) return undefined;
  try {
    const nt = await refreshTokens(refresh);
    await q.query(
      `update discord_tokens set access_token_enc=$2, refresh_token_enc=$3, expires_at=$4::timestamptz, updated_at=now() where user_id=$1`,
      [userId, encryptSecret(nt.accessToken), encryptSecret(nt.refreshToken), nt.expiresAt.toISOString()],
    );
    return nt.accessToken;
  } catch {
    return undefined;
  }
}

/** Re-checks Discord membership server-side when the cached result is older than the TTL. */
async function revalidateMembership(q: Queryable, s: Row, force = false) {
  const checkedAt = s.membership_checked_at ? new Date(s.membership_checked_at).getTime() : 0;
  if (!force && s.membership_status === 'member' && Date.now() - checkedAt < env.membershipTtlMs) {
    return { status: 'member' as const, stale: false };
  }
  const token = env.discord.botToken ? undefined : await userAccessToken(q, s.user_id);
  const result = await checkGuildMembership(s.discord_id, token);
  if (result === 'member') {
    await q.query(
      `update sessions set membership_status='member', membership_checked_at=now(), membership_confirmed_at=now() where id=$1`,
      [s.id],
    );
    return { status: 'member' as const, stale: false };
  }
  if (result === 'not_member') {
    await q.query(`update sessions set membership_status='not_member', membership_checked_at=now() where id=$1`, [s.id]);
    return { status: 'not_member' as const, stale: false };
  }
  // Provider error / expired user token. Access is never granted from the error itself:
  // it continues only inside the grace window after the LAST CONFIRMED membership.
  await q.query(
    `update sessions set membership_checked_at=now(),
            membership_status = case when membership_status='member' then 'member' else 'error' end where id=$1`,
    [s.id],
  );
  const confirmed = s.membership_confirmed_at ? new Date(s.membership_confirmed_at).getTime() : 0;
  if (s.membership_status === 'member' && Date.now() - confirmed < env.membershipGraceMs) {
    return { status: 'member' as const, stale: true };
  }
  return { status: 'error' as const, stale: false };
}

async function readSession(force: boolean): Promise<SessionState> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return { status: 'anonymous' };
  const db = await getDb();
  const [s] = await db.query(
    `select s.*, p.discord_id,p.google_sub, p.is_demo as profile_demo from sessions s join profiles p on p.id = s.user_id
      where s.id = $1 and s.expires_at > now()`,
    [hashToken(token)],
  );
  if (!s) return { status: 'anonymous' };
  if (s.profile_demo || s.is_demo) {
    // Demo personas exist only while the server runs in explicit demo mode.
    if (!env.demoMode) return { status: 'anonymous' };
    return { status: 'ok', userId: s.user_id, sessionId: s.id, stale: false };
  }
  if(s.auth_provider==='google') return s.google_sub?{status:'ok',userId:s.user_id,sessionId:s.id,stale:false}:{status:'anonymous'};
  if(!s.discord_id)return {status:'anonymous'};
  const m = await revalidateMembership(db, s, force);
  if (m.status === 'member') return { status: 'ok', userId: s.user_id, sessionId: s.id, stale: m.stale };
  if (m.status === 'not_member') return { status: 'not_member', userId: s.user_id, sessionId: s.id };
  return { status: 'check_failed', userId: s.user_id, sessionId: s.id };
}

export const getSession = cache(() => readSession(false));
export const recheckSession = () => readSession(true);

export const getActor = cache(async (): Promise<Actor | null> => {
  const s = await getSession();
  if (s.status !== 'ok') return null;
  return loadActor(await getDb(), s.userId);
});

/** Page guard: every /app page goes through here. */
export async function requireActor(opts: { allowNotOnboarded?: boolean } = {}): Promise<Actor> {
  const s = await getSession();
  if (s.status === 'anonymous') redirect('/login');
  if (s.status === 'not_member') redirect('/join');
  if (s.status === 'check_failed') redirect('/auth/unavailable');
  const actor = await getActor();
  if (!actor) redirect('/login');
  if (!actor.onboarded && !opts.allowNotOnboarded) redirect('/onboarding');
  return actor;
}

/** Server-action guard: throws instead of redirecting. */
export async function actionActor(): Promise<Actor> {
  const s = await getSession();
  if (s.status !== 'ok') throw new AppError('UNAUTHENTICATED', 'Сессия истекла или доступ приостановлен. Войдите снова.');
  const actor = await getActor();
  if (!actor) throw new AppError('UNAUTHENTICATED', 'Сессия истекла. Войдите снова.');
  return actor;
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.query(`delete from sessions where id = $1`, [hashToken(token)]);
  }
  store.delete(SESSION_COOKIE);
}
