import 'server-only';
import type { Queryable } from '../db/client';
import { env } from '../env';
import { audit } from '../platform';
import type { MembershipResult } from './discord';

/** Identity confirmed by Supabase Auth (the server re-reads it with auth.getUser()). */
export interface VerifiedIdentity {
  authUserId: string;
  /** Only an address Supabase marked as confirmed. Unconfirmed addresses are never used for access. */
  verifiedEmail: string | null;
  name: string;
  avatarUrl: string | null;
  discordUserId: string | null;
  /** Result of the server-side Discord server check, or null when it was not performed. */
  membership: MembershipResult | null;
}

export interface ProvisionResult { profileId: string; created: boolean; onboarded: boolean; acceptedInvitations: number }

const clean = (s: string | null | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Creates or links the platform profile for a signed-in Supabase user. Idempotent: one
 * auth user → exactly one profile (profiles.auth_user_id is unique), repeated sign-ins never
 * create duplicates. Privileges come only from verified-email invitations or the explicit
 * BOOTSTRAP_ADMIN_EMAILS list — never from anything typed into a form.
 */
export async function provisionProfile(q: Queryable, id: VerifiedIdentity): Promise<ProvisionResult> {
  const email = id.verifiedEmail ? id.verifiedEmail.trim().toLowerCase() : null;
  // The name leadership entered for a verified address is used only when the profile is first created.
  const [named] = email
    ? await q.query(`select invitee_name from invitations where lower(email) = $1 and invitee_name is not null
                      and accepted_at is null and revoked_at is null and expires_at > now() order by created_at limit 1`, [email])
    : [];
  let [p] = await q.query(`select * from profiles where auth_user_id = $1 for update`, [id.authUserId]);
  let created = false;
  if (!p && id.discordUserId) {
    // A profile created by the previous Discord login (before Supabase Auth) is linked, not duplicated.
    [p] = await q.query(
      `update profiles set auth_user_id = $1 where id = (
         select id from profiles where discord_id = $2 and auth_user_id is null and not is_demo limit 1)
       and auth_user_id is null returning *`, [id.authUserId, id.discordUserId]);
  }
  if (!p) {
    const name = clean(named?.invitee_name, 80) || clean(id.name, 80) || (email ? email.split('@')[0] : 'Участник');
    [p] = await q.query(
      `insert into profiles (auth_user_id, display_name, avatar_url, email, discord_id, discord_user_id)
       values ($1, $2, $3, $4, $5, $5)
       on conflict (auth_user_id) do update set auth_user_id = excluded.auth_user_id
       returning *, (xmax = 0) as inserted`,
      [id.authUserId, name, id.avatarUrl, email, id.discordUserId]);
    created = Boolean(p.inserted);
  }
  if (p.is_demo) throw new Error('Synthetic profiles cannot be used for sign-in');

  // Keep the verified e-mail and Discord identity current (never overwrite with unverified data).
  if (email && p.email !== email) {
    const [taken] = await q.query(`select id from profiles where lower(email) = $1 and id <> $2`, [email, p.id]);
    if (!taken) await q.query(`update profiles set email = $2 where id = $1`, [p.id, email]);
  }
  if (p.discord_user_id !== id.discordUserId) {
    await q.query(
      `update profiles set discord_user_id = $2, discord_membership = 'unknown',
         discord_membership_checked_at = null, discord_membership_guild_id = null where id = $1`,
      [p.id, id.discordUserId]);
  }
  if (!p.avatar_url && id.avatarUrl) await q.query(`update profiles set avatar_url = $2 where id = $1`, [p.id, id.avatarUrl]);
  if (id.membership) {
    await q.query(
      `update profiles set discord_membership = $2, discord_membership_checked_at = now(),
         discord_membership_guild_id = $3 where id = $1`,
      [p.id, id.membership, env.discord.guildId]);
  }
  await q.query(`update profiles set last_seen_at = now() where id = $1`, [p.id]);

  const eligibleEmail = !env.discord.requireMembership || id.membership === 'member' ? email : null;
  const acceptedInvitations = eligibleEmail ? await applyInvitations(q, p.id, eligibleEmail) : 0;
  if (eligibleEmail && env.bootstrapAdminEmails.includes(eligibleEmail)) await bootstrapAdmin(q, p.id);
  await audit(q, p.id, 'auth.sign_in', { type: 'profile', id: p.id }, { created, invitations: acceptedInvitations });
  return { profileId: p.id, created, onboarded: Boolean(p.onboarded_at), acceptedInvitations };
}

/** Applies pending, unexpired invitations addressed to a VERIFIED e-mail. */
export async function applyInvitations(q: Queryable, profileId: string, verifiedEmail: string): Promise<number> {
  const invites = await q.query(
    `select * from invitations where lower(email) = lower($1) and accepted_at is null and revoked_at is null
       and expires_at > now() order by created_at for update`, [verifiedEmail]);
  const departments = [...new Set(invites.flatMap((invite) => invite.department_id ? [invite.department_id] : []))];
  if (departments.length) {
    await q.query(`select id from departments where id = any($1::uuid[]) order by id for update`, [departments]);
  }
  for (const inv of invites) {
    if (inv.org_role) {
      const granted = await q.query(
        `insert into organization_role_assignments (user_id, role, granted_by, note, permissions)
         values ($1, $2, $3, 'Приглашение по e-mail', $4)
         on conflict (user_id, role) where revoked_at is null do update set permissions = excluded.permissions
         returning id`,
        [profileId, inv.org_role, inv.invited_by, inv.org_role === 'curator' ? inv.curator_permissions : []]);
      if (granted.length) await audit(q, inv.invited_by, 'role.grant', { type: 'profile', id: profileId }, { role: inv.org_role, via: 'invitation', invitationId: inv.id });
    }
    if (inv.department_id) {
      const [current] = await q.query(
        `select id, role from department_memberships where department_id = $1 and user_id = $2 and ended_at is null`,
        [inv.department_id, profileId]);
      if (!current || current.role !== inv.department_role) {
        if (current) await q.query(`update department_memberships set ended_at = now() where id = $1`, [current.id]);
        if (inv.department_role === 'head') {
          // The invitation was issued by CEO / Platform admin; the previous Head stays as a member.
          const demoted = await q.query<{ user_id: string }>(
            `update department_memberships set role = 'staff'
              where department_id = $1 and role = 'head' and ended_at is null returning user_id`, [inv.department_id]);
          for (const previous of demoted) {
            await audit(q, inv.invited_by, 'department.member.set', { type: 'department', id: inv.department_id },
              { userId: previous.user_id, role: 'staff', via: 'invitation', invitationId: inv.id });
          }
        }
        await q.query(
          `insert into department_memberships (department_id, user_id, role, title, granted_by) values ($1, $2, $3, $4, $5)`,
          [inv.department_id, profileId, inv.department_role, inv.title, inv.invited_by]);
        const [d] = await q.query(`select slug from departments where id = $1`, [inv.department_id]);
        await audit(q, inv.invited_by, 'department.member.set', { type: 'department', id: d?.slug }, { userId: profileId, role: inv.department_role, via: 'invitation' });
      }
    }
    await q.query(`update invitations set accepted_at = now(), accepted_by = $2 where id = $1`, [inv.id, profileId]);
    await audit(q, profileId, 'invitation.accept', { type: 'invitation', id: inv.id }, { email: verifiedEmail });
  }
  return invites.length;
}

async function bootstrapAdmin(q: Queryable, profileId: string) {
  const r = await q.query(
    `insert into organization_role_assignments (user_id, role, note)
     select $1, 'platform_admin', 'BOOTSTRAP_ADMIN_EMAILS'
     where not exists (select 1 from organization_role_assignments where user_id = $1 and role = 'platform_admin')
     on conflict (user_id, role) where revoked_at is null do nothing returning id`, [profileId]);
  if (r.length) await audit(q, null, 'role.bootstrap', { type: 'profile', id: profileId }, { role: 'platform_admin' });
}
