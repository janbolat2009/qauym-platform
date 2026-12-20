import 'server-only';
import { env } from '../env';

const API = 'https://discord.com/api/v10';

export type MembershipResult = 'member' | 'not_member' | 'error';

/** Scopes requested from Discord through Supabase Auth. */
export function discordScopes() {
  return env.discord.guildId && !env.discord.botToken ? 'identify email guilds.members.read' : 'identify email';
}

/**
 * Membership in the configured QAUYM Discord server. Signing in with Discord alone never proves
 * membership: the server asks Discord directly (bot token, or the user's OAuth token with the
 * guilds.members.read scope). Any unexpected answer is 'error' and never grants access.
 */
export async function checkGuildMembership(discordUserId: string, userAccessToken?: string | null): Promise<MembershipResult> {
  const { botToken, guildId } = env.discord;
  if (!guildId || !discordUserId) return 'error';
  if (!botToken && !userAccessToken) return 'error';
  try {
    const res = botToken
      ? await fetch(`${API}/guilds/${guildId}/members/${encodeURIComponent(discordUserId)}`, {
          headers: { Authorization: `Bot ${botToken}` }, cache: 'no-store', signal: AbortSignal.timeout(8000),
        })
      : await fetch(`${API}/users/@me/guilds/${guildId}/member`, {
          headers: { Authorization: `Bearer ${userAccessToken}` }, cache: 'no-store', signal: AbortSignal.timeout(8000),
        });
    if (res.ok) return 'member';
    if (res.status === 404) return 'not_member';
    return 'error';
  } catch {
    return 'error';
  }
}
