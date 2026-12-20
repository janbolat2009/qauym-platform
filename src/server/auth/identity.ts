import 'server-only';
import type { User } from '@supabase/supabase-js';
import type { VerifiedIdentity } from './provision';

const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
const discordId = (value: unknown) => {
  const id = text(value);
  return id && /^\d{17,20}$/.test(id) ? id : null;
};

export function discordIdentity(user: User): string | null {
  const identity = user.identities?.find((candidate) => candidate.provider === 'discord');
  if (!identity) return null;
  return discordId(identity.identity_data?.provider_id) ?? discordId(identity.identity_data?.sub) ?? discordId(identity.id);
}

/** Auth user from Supabase getUser or a successful PKCE code exchange. */
export function identityFromUser(user: User): VerifiedIdentity {
  const email = user.email_confirmed_at ? text(user.email)?.toLowerCase() : undefined;
  // user_metadata is editable by the account holder. Use provider identities for role grants.
  const provider = user.identities?.find(({ provider, identity_data: claims }) =>
    (provider === 'google' || provider === 'discord') && claims?.email_verified === true &&
    Boolean(email) && text(claims.email)?.toLowerCase() === email);
  const meta = user.user_metadata ?? {};
  return {
    authUserId: user.id,
    verifiedEmail: provider ? email ?? null : null,
    name: text(meta.full_name) ?? text(meta.name) ?? text(meta.user_name) ?? '',
    avatarUrl: text(meta.avatar_url),
    discordUserId: discordIdentity(user),
    membership: null,
  };
}
