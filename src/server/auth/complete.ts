import 'server-only';
import type { User } from '@supabase/supabase-js';
import { getDb } from '../db/client';
import { env } from '../env';
import { homePath, loadActor } from '../authz';
import { checkGuildMembership } from './discord';
import { provisionProfile, type VerifiedIdentity } from './provision';

/** Reads the verified identity out of a Supabase user (server-side, after getUser / code exchange). */
export function identityFromUser(user: User, membership: VerifiedIdentity['membership'] = null): VerifiedIdentity {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const discord = user.identities?.find((i) => i.provider === 'discord');
  const discordMeta = (discord?.identity_data ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  // An OAuth provider may return an address it has not verified; such an address is ignored.
  const providerSaysUnverified = discord && discordMeta.email_verified === false;
  const verifiedEmail = user.email && user.email_confirmed_at && !providerSaysUnverified ? user.email : null;
  const custom = (meta.custom_claims ?? {}) as Record<string, unknown>;
  return {
    authUserId: user.id,
    verifiedEmail,
    name: str(custom.global_name) ?? str(meta.full_name) ?? str(meta.name) ?? str(meta.user_name) ?? '',
    avatarUrl: str(meta.avatar_url),
    discordUserId: str(discordMeta.provider_id) ?? str(discordMeta.sub) ?? (discord ? str(discord.id) : null),
    membership,
  };
}

/** Creates/links the profile, applies invitations and returns where the person should go next. */
export async function completeSignIn(user: User, providerToken?: string | null): Promise<string> {
  let membership: VerifiedIdentity['membership'] = null;
  const base = identityFromUser(user);
  if (env.discord.guildId && base.discordUserId) {
    membership = await checkGuildMembership(base.discordUserId, providerToken);
  }
  const db = await getDb();
  const result = await db.tx((q) => provisionProfile(q, { ...base, membership }));
  if (env.discord.requireMembership && membership !== 'member') {
    return membership === 'error' ? '/join?error=check' : '/join';
  }
  if (!result.onboarded) return '/onboarding';
  const actor = await loadActor(db, result.profileId);
  return actor ? homePath(actor) : '/app';
}
