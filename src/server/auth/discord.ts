import 'server-only';
import { env } from '../env';

const API = 'https://discord.com/api/v10';
const MEMBERSHIP_MAX_AGE_MS = 5 * 60_000;

export type MembershipResult = 'member' | 'not_member' | 'error';
export type MembershipBlock = 'link' | 'reconnect' | 'check' | 'not_member';

export interface StoredMembership {
  discord_user_id: string | null;
  discord_membership: MembershipResult | 'unknown';
  discord_membership_checked_at: string | Date | null;
  discord_membership_guild_id: string | null;
}

export function hasFreshMembership(profile: StoredMembership, userId: string, guildId: string, now = Date.now()) {
  if (profile.discord_membership !== 'member' || profile.discord_user_id !== userId ||
      profile.discord_membership_guild_id !== guildId || !profile.discord_membership_checked_at) return false;
  const age = now - new Date(profile.discord_membership_checked_at).getTime();
  return age >= 0 && age < MEMBERSHIP_MAX_AGE_MS;
}

/** Scopes requested from Discord through Supabase Auth. */
export function discordScopes() {
  return env.discord.guildId && !env.discord.botToken ? 'identify email guilds.members.read' : 'identify email';
}

/** Check the official guild. Any ambiguous response denies access. */
export async function checkGuildMembership(userId: string, userAccessToken?: string | null): Promise<MembershipResult> {
  const { botToken, guildId } = env.discord;
  if (!guildId || !/^\d{17,20}$/.test(guildId) || !/^\d{17,20}$/.test(userId)) return 'error';
  if (!botToken && !userAccessToken) return 'error';
  const options: RequestInit = {
    headers: { Authorization: botToken ? `Bot ${botToken}` : `Bearer ${userAccessToken}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  };
  try {
    if (!botToken) {
      // The OAuth callback can also carry a Google token. Verify the Discord subject before use.
      const identity = await fetch(`${API}/users/@me`, options);
      if (!identity.ok || (await identity.json()).id !== userId) return 'error';
    }
    const path = botToken ? `/guilds/${guildId}/members/${userId}` : `/users/@me/guilds/${guildId}/member`;
    const response = await fetch(API + path, options);
    if (response.ok) {
      const member = await response.json();
      if (!member || typeof member !== 'object') return 'error';
      if (member.user?.id !== userId && (botToken || member.user)) return 'error';
      if (member.pending === true) return 'not_member';
      return typeof member.joined_at === 'string' ? 'member' : 'error';
    }
    if (response.status === 404 && (await response.json()).code === 10007) return 'not_member';
    return 'error';
  } catch {
    return 'error';
  }
}
