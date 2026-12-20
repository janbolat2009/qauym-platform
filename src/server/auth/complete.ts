import 'server-only';
import type { User } from '@supabase/supabase-js';
import { getDb } from '../db/client';
import { env } from '../env';
import { homePath, loadActor } from '../authz';
import { checkGuildMembership } from './discord';
import { identityFromUser } from './identity';
import { provisionProfile } from './provision';

/** Creates/links the profile, applies invitations and returns where the person should go next. */
export async function completeSignIn(user: User, providerToken?: string | null): Promise<string> {
  const identity = identityFromUser(user);
  // Let Google-first members link Discord before creating a new profile. This also
  // lets provisioning adopt an existing legacy Discord profile on the first completion.
  if (env.discord.requireMembership && !identity.discordUserId) return '/join';
  const membership = identity.discordUserId && (env.discord.botToken || providerToken)
    ? await checkGuildMembership(identity.discordUserId, providerToken)
    : null;
  const db = await getDb();
  const result = await db.tx((q) => provisionProfile(q, { ...identity, membership }));
  if (env.discord.requireMembership && membership !== 'member') return '/join';
  if (!result.onboarded) return '/onboarding';
  const actor = await loadActor(db, result.profileId);
  return actor ? homePath(actor) : '/app';
}
