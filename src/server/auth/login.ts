import 'server-only';
import { getDb, type Queryable } from '../db/client';
import { env } from '../env';
import { audit } from '../platform';
import { AppError } from '../errors';
import { DEMO_PERSONAS } from '../db/seed';
import { avatarUrl, checkGuildMembership, encryptSecret, exchangeCode, fetchDiscordUser } from './discord';
import { createSession } from './session';

export type LoginOutcome = { token: string; next: '/app' | '/onboarding' | '/join' | '/auth/unavailable' };

/**
 * Discord OAuth callback: exchange the code, upsert the profile, store tokens (encrypted),
 * apply the explicit bootstrap config and check guild membership server-side.
 * A provider error never grants access: the session starts with membership "error".
 */
export async function completeDiscordLogin(code: string,linkUserId?:string): Promise<LoginOutcome> {
  const tokens = await exchangeCode(code);
  const user = await fetchDiscordUser(tokens.accessToken);
  const membership = await checkGuildMembership(user.id, env.discord.botToken ? undefined : tokens.accessToken);
  const db = await getDb();
  return db.tx(async (q) => {
    const email=user.verified?user.email??null:null;
    const [existing]=await q.query('select * from profiles where discord_id=$1 or lower(email)=lower($2) order by (discord_id=$1) desc nulls last limit 1',[user.id,email]);
    if(existing&&(existing.discord_id!==user.id&&existing.id!==linkUserId||linkUserId&&existing.id!==linkUserId))throw new AppError('CONFLICT','Привяжите Discord в настройках существующего профиля');
    let p=existing;
    if(linkUserId){
      const [linked]=await q.query('select * from profiles where id=$1 for update',[linkUserId]);
      if(!linked||linked.is_demo||(linked.discord_id&&linked.discord_id!==user.id))throw new AppError('FORBIDDEN','Нельзя привязать этот аккаунт');
      [p]=await q.query('update profiles set discord_id=$2,email=coalesce(email,$3) where id=$1 returning *',[linkUserId,user.id,email]);
    }else if(!p){
      [p]=await q.query('insert into profiles(discord_id,display_name,avatar_url,email) values($1,$2,$3,$4) returning *',[user.id,(user.global_name||user.username).slice(0,80),avatarUrl(user),email]);
    }else if(!p.email&&email) await q.query('update profiles set email=$2 where id=$1',[p.id,email]);
    if (p.is_demo) throw new AppError('FORBIDDEN', 'Этот профиль недоступен');
    await q.query(
      `insert into discord_tokens (user_id, access_token_enc, refresh_token_enc, expires_at, scope) values ($1,$2,$3,$4::timestamptz,$5)
       on conflict (user_id) do update set access_token_enc=excluded.access_token_enc, refresh_token_enc=excluded.refresh_token_enc,
         expires_at=excluded.expires_at, scope=excluded.scope, updated_at=now()`,
      [p.id, encryptSecret(tokens.accessToken), encryptSecret(tokens.refreshToken), tokens.expiresAt.toISOString(), tokens.scope],
    );
    if(membership==='member') await applyBootstrap(q, p.id, user.id);
    const m = membership === 'member' ? 'member' : membership === 'not_member' ? 'not_member' : 'error';
    const token = await createSession(q, p.id, { membership: m });
    await audit(q, p.id, 'auth.login', { type: 'profile', id: p.id }, { membership: m });
    const next = m === 'not_member' ? '/join' : m === 'error' ? '/auth/unavailable' : p.onboarded_at ? '/app' : '/onboarding';
    return { token, next };
  });
}

/** Privileged roles only from explicit Discord IDs in server config — never "first user becomes CEO". */
async function applyBootstrap(q: Queryable, userId: string, discordId: string) {
  const grants: string[] = [];
  if (env.bootstrapCeoDiscordIds.includes(discordId)) grants.push('ceo');
  if (env.bootstrapTechAdminDiscordIds.includes(discordId)) grants.push('technical_admin');
  for (const role of grants) {
    const r = await q.query(
      `insert into organization_role_assignments (user_id, role, note) values ($1, $2, 'Bootstrap из конфигурации сервера')
       on conflict (user_id, role) where revoked_at is null do nothing returning id`,
      [userId, role],
    );
    if (r.length) await audit(q, null, 'role.bootstrap', { type: 'profile', id: userId }, { role });
  }
}

/** Demo personas: only with DEMO_MODE=true, only synthetic is_demo profiles, never real roles. */
export async function demoLogin(personaKey: string): Promise<string> {
  if (!env.demoMode) throw new AppError('FORBIDDEN', 'Демонстрационный вход выключен');
  const persona = DEMO_PERSONAS.find((p) => p.key === personaKey);
  if (!persona) throw new AppError('VALIDATION', 'Неизвестная демо-роль');
  const db = await getDb();
  return db.tx(async (q) => {
    const [p] = await q.query(`select id from profiles where display_name = $1 and is_demo limit 1`, [persona.name]);
    if (!p) throw new AppError('NOT_FOUND', 'Демо-данные ещё не созданы');
    return createSession(q, p.id, { isDemo: true, membership: 'member' });
  });
}
