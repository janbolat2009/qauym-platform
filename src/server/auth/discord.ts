import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../env';

const API = 'https://discord.com/api/v10';

export type MembershipResult = 'member' | 'not_member' | 'error';

export interface DiscordTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scope: string;
}

export interface DiscordUser {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  email?:string|null;
  verified?:boolean;
}

/** With a bot token we only need `identify`; membership is read with the bot. */
export function oauthScopes() {
  return env.discord.botToken ? 'identify email' : 'identify email guilds.members.read';
}

export function redirectUri() {
  return `${env.appUrl}/api/auth/discord/callback`;
}

export function authorizeUrl(state: string) {
  const p = new URLSearchParams({
    client_id: env.discord.clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: oauthScopes(),
    state,
    prompt: 'none',
  });
  return `https://discord.com/oauth2/authorize?${p}`;
}

async function tokenRequest(body: Record<string, string>): Promise<DiscordTokens> {
  const res = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.discord.clientId, client_secret: env.discord.clientSecret, ...body }),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`discord_token_${res.status}`);
  const j = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number; scope: string };
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token,
    expiresAt: new Date(Date.now() + j.expires_in * 1000),
    scope: j.scope,
  };
}

export const exchangeCode = (code: string) =>
  tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri() });

export const refreshTokens = (refreshToken: string) =>
  tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });

export async function fetchDiscordUser(accessToken: string): Promise<DiscordUser> {
  const res = await fetch(`${API}/users/@me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`discord_me_${res.status}`);
  return (await res.json()) as DiscordUser;
}

export function avatarUrl(u: DiscordUser) {
  return u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : null;
}

/**
 * Membership in the configured QAUYM guild. A successful OAuth login alone
 * never proves membership. Any unexpected provider answer is 'error' and
 * never grants access.
 */
export async function checkGuildMembership(
  discordUserId: string,
  userAccessToken?: string,
): Promise<MembershipResult | 'unauthorized'> {
  const { botToken, guildId } = env.discord;
  try {
    const res = botToken
      ? await fetch(`${API}/guilds/${guildId}/members/${discordUserId}`, {
          headers: { Authorization: `Bot ${botToken}` },
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        })
      : await fetch(`${API}/users/@me/guilds/${guildId}/member`, {
          headers: { Authorization: `Bearer ${userAccessToken ?? ''}` },
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        });
    if (res.ok) return 'member';
    if (res.status === 404) return 'not_member';
    if (res.status === 401 && !botToken) return 'unauthorized';
    return 'error';
  } catch {
    return 'error';
  }
}

// ───────────── token encryption at rest (AES-256-GCM) ─────────────
function key() {
  return createHash('sha256').update(`qauym-token-key:${env.sessionSecret}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

export function decryptSecret(enc: string): string | null {
  try {
    const [iv, tag, data] = enc.split('.').map((s) => Buffer.from(s, 'base64url'));
    const d = createDecipheriv('aes-256-gcm', key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
