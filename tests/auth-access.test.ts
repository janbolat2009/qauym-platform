import { randomUUID } from 'node:crypto';
import type { User, UserIdentity } from '@supabase/supabase-js';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { completeSignIn } from '@/server/auth/complete';
import { checkGuildMembership, hasFreshMembership } from '@/server/auth/discord';
import { identityFromUser } from '@/server/auth/identity';
import { getSession } from '@/server/auth/session';
import { homePath, loadActor } from '@/server/authz';
import type { Database } from '@/server/db/client';
import { env } from '@/server/env';
import { actor, seededDb } from './helpers';
import { TEST_PERSONAS } from './fixtures/seed';
import { createInvitation, revokeOrgRole } from '@/server/domain/organization';

const runtime = vi.hoisted(() => ({ user: null as User | null, db: undefined as Database | undefined }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/server/supabase/server', () => ({
  supabaseServer: async () => ({ auth: { getUser: async () => ({ data: { user: runtime.user }, error: null }) } }),
}));
vi.mock('@/server/db/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/server/db/client')>(),
  getDb: async () => runtime.db,
}));

const guildId = '111111111111111111';
const discordId = '222222222222222222';
const email = 'team@example.test';

function identity(provider: string, claims: Record<string, unknown>, id = randomUUID() as string): UserIdentity {
  return { id, identity_id: randomUUID(), provider, user_id: 'test', identity_data: claims };
}

function account(identities: UserIdentity[], address = email): User {
  return {
    id: randomUUID(), aud: 'authenticated', created_at: '2026-01-01T00:00:00Z',
    email: address, email_confirmed_at: '2026-01-02T00:00:00Z', user_metadata: {}, app_metadata: {}, identities,
  };
}

const google = (address = email) => identity('google', { email: address, email_verified: true });
const discord = () => identity('discord', { sub: discordId, email, email_verified: true });
const member = () => Response.json({ user: { id: discordId }, joined_at: '2025-01-01T00:00:00Z', pending: false });
const missing = () => Response.json({ code: 10007 }, { status: 404 });

const originalDiscord = { ...env.discord };
const originalBootstrap = env.bootstrapAdminEmails;
const originalSupabase = { ...env.supabase };
beforeEach(() => {
  Object.assign(env.discord, { guildId, botToken: '', requireMembership: false });
  Object.assign(env.supabase, { url: 'https://supabase.example.test', publishableKey: 'test' });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  runtime.user = null;
  Object.assign(env.discord, originalDiscord);
  Object.assign(env.supabase, originalSupabase);
  env.bootstrapAdminEmails = originalBootstrap;
});

describe('trusted OAuth identities', () => {
  it('only uses the confirmed address of a matching, verified OAuth identity', () => {
    const impostor = account([identity('discord', { email, email_verified: false })]);
    impostor.user_metadata = { email_verified: true, provider_id: discordId };
    expect(identityFromUser(impostor)).toMatchObject({ verifiedEmail: null, discordUserId: null });
    expect(identityFromUser(account([google('other@example.test')])).verifiedEmail).toBeNull();
    expect(identityFromUser(account([google()], email.toUpperCase())).verifiedEmail).toBe(email);
    expect(identityFromUser({ ...account([google()]), email_confirmed_at: undefined }).verifiedEmail).toBeNull();
    expect(identityFromUser(account([discord()])).discordUserId).toBe(discordId);
  });
});

describe('Discord guild membership', () => {
  it('confirms the right member and rejects unverified or ambiguous API responses', async () => {
    env.discord.botToken = 'test-bot';
    const fetch = vi.fn()
      .mockResolvedValueOnce(member())
      .mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(Response.json({ code: 10004 }, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ user: { id: discordId }, pending: true }))
      .mockResolvedValueOnce(Response.json({}, { status: 429 }))
      .mockRejectedValueOnce(new Error('network'));
    vi.stubGlobal('fetch', fetch);
    for (const result of ['member', 'not_member', 'error', 'not_member', 'error', 'error']) {
      expect(await checkGuildMembership(discordId)).toBe(result);
    }
    expect(fetch).toHaveBeenCalledWith(`https://discord.com/api/v10/guilds/${guildId}/members/${discordId}`,
      expect.objectContaining({ headers: { Authorization: 'Bot test-bot' }, cache: 'no-store' }));
  });

  it('binds an OAuth-only check to the same Discord identity', async () => {
    env.discord.botToken = '';
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ id: '999999999999999999' }));
    vi.stubGlobal('fetch', fetch);
    expect(await checkGuildMembership(discordId, 'test-access-token')).toBe('error');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('expires membership and scopes it to the guild and linked account', () => {
    const now = Date.now();
    const checked = { discord_user_id: discordId, discord_membership: 'member' as const,
      discord_membership_checked_at: new Date(now), discord_membership_guild_id: guildId };
    expect(hasFreshMembership(checked, discordId, guildId, now)).toBe(true);
    expect(hasFreshMembership(checked, discordId, guildId, now + 300_000)).toBe(false);
    expect(hasFreshMembership(checked, discordId, 'another-guild', now)).toBe(false);
    expect(hasFreshMembership(checked, 'another-account', guildId, now)).toBe(false);
  });
});

describe('completion and access', () => {
  let db: Database;
  beforeAll(async () => { db = await seededDb(); runtime.db = db; });
  afterAll(async () => { await db?.close(); runtime.db = undefined; });

  it('holds a Google login at Discord linking, then applies a Head invitation after confirmation', async () => {
    env.discord.requireMembership = true;
    env.discord.botToken = 'test-bot';
    const admin = await actor(db, TEST_PERSONAS.platformAdmin);
    await db.tx((q) => createInvitation(q, admin, { email, departmentSlug: 'mass_media', departmentRole: 'head' }));
    const user = account([google()]);
    const fetch = vi.fn().mockResolvedValueOnce(missing()).mockResolvedValueOnce(member()).mockResolvedValueOnce(member());
    vi.stubGlobal('fetch', fetch);

    runtime.user = user;
    expect(await completeSignIn(user)).toBe('/join');
    expect(await getSession()).toEqual({ status: 'not_member', reason: 'link' });
    expect(fetch).not.toHaveBeenCalled();

    user.identities?.push(discord());
    expect(await completeSignIn(user)).toBe('/join');
    expect(await getSession()).toEqual({ status: 'not_member', reason: 'not_member' });
    const [profile] = await db.query(`select id from profiles where auth_user_id=$1`, [user.id]);
    expect(homePath((await loadActor(db, profile.id))!)).toBe('/app');

    expect(await completeSignIn(user)).toBe('/onboarding');
    expect(await getSession()).toEqual({ status: 'ok', userId: profile.id });
    expect(homePath((await loadActor(db, profile.id))!)).toBe('/app/departments/mass_media');
    await db.query(`update profiles set onboarded_at=now() where id=$1`, [profile.id]);
    expect(await completeSignIn(user)).toBe('/app/departments/mass_media');
    expect(await db.query(`select id from profiles where auth_user_id=$1`, [user.id])).toEqual([{ id: profile.id }]);

    await db.query(`update profiles set discord_membership_checked_at=now() - interval '6 minutes' where id=$1`, [profile.id]);
    fetch.mockResolvedValueOnce(Response.json({}, { status: 503 }));
    expect(await getSession()).toEqual({ status: 'not_member', reason: 'check' });
    user.identities = [google()];
    expect(await getSession()).toEqual({ status: 'not_member', reason: 'link' });
  });

  it('does not bootstrap an administrator again after their role is revoked', async () => {
    const address = 'bootstrap@example.test';
    env.bootstrapAdminEmails = [address];
    const admin = await actor(db, TEST_PERSONAS.platformAdmin);
    const accountToBootstrap = account([google(address)], address);
    expect(await completeSignIn(accountToBootstrap)).toBe('/onboarding');
    const [row] = await db.query(
      `select r.id, r.user_id from organization_role_assignments r join profiles p on p.id=r.user_id
       where p.auth_user_id=$1 and r.role='platform_admin' and r.revoked_at is null`, [accountToBootstrap.id]);
    expect(row).toBeTruthy();
    await db.tx((q) => revokeOrgRole(q, admin, row.id));
    await completeSignIn(accountToBootstrap);
    expect((await loadActor(db, row.user_id))?.orgRoles).toEqual([]);
  });
});
