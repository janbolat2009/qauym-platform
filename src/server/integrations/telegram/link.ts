import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import type { Actor } from '../../authz';
import type { Queryable } from '../../db/client';
import { conflict, forbidden, invalid } from '../../errors';

type Pending = { id: string; pending_user_id: string; pending_username: string | null };
export const assertRealActor = (actor: Actor) => {
  if (actor.isDemo || !actor.onboarded) throw forbidden('Telegram is available only to completed real accounts.');
};
const hash = (raw: string) => createHash('sha256').update(raw).digest('hex');

export async function telegramLinkState(q: Queryable, actor: Actor) {
  assertRealActor(actor);
  const [active] = await q.query<{ telegram_user_id: string; telegram_username: string | null }>(
    'select telegram_user_id,telegram_username from telegram_connections where profile_id=$1 and revoked_at is null',
    [actor.id]);
  const [pending] = await q.query<Pending>(
    'select id,pending_user_id,pending_username from telegram_link_tokens where profile_id=$1 and used_at is null and expires_at>now() and pending_user_id is not null order by expires_at desc limit 1',
    [actor.id]);
  return { active: active ?? null, pending: pending ?? null };
}

/** Call in a transaction. The raw, 10-minute token is never stored. */
export async function createTelegramLink(q: Queryable, actor: Actor) {
  assertRealActor(actor);
  await q.query('select id from profiles where id=$1 for update', [actor.id]);
  if ((await telegramLinkState(q, actor)).active) throw conflict('Unlink your current Telegram account first.');
  await q.query('update telegram_link_tokens set used_at=now() where profile_id=$1 and used_at is null', [actor.id]);
  const token = randomBytes(24).toString('base64url');
  await q.query(
    'insert into telegram_link_tokens(profile_id,token_hash,expires_at) values($1,$2,now()+interval \'10 minutes\')',
    [actor.id, hash(token)]);
  return token;
}

/** Private Telegram chat claim; the website account must confirm it separately. */
export async function claimTelegramLink(q: Queryable, token: string, userId: string, chatId: string, username?: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token) || !/^\d+$/.test(userId) || userId !== chatId) return false;
  const [claim] = await q.query(
    `update telegram_link_tokens t set pending_user_id=$2,pending_chat_id=$3,pending_username=$4
     from profiles p where t.token_hash=$1 and p.id=t.profile_id and not p.is_demo and p.onboarded_at is not null
       and t.used_at is null and t.expires_at>now() and (t.pending_user_id is null or t.pending_user_id=$2)
       returning t.id`,
    [hash(token), userId, chatId, username?.slice(0, 32) || null]);
  return Boolean(claim);
}

export async function confirmTelegramLink(q: Queryable, actor: Actor, id: string) {
  assertRealActor(actor);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw invalid('Invalid linking request.');
  await q.query('select id from profiles where id=$1 for update', [actor.id]);
  const [request] = await q.query(
    `select * from telegram_link_tokens where id=$1 and profile_id=$2 and used_at is null
       and expires_at>now() and pending_user_id is not null and pending_chat_id=pending_user_id for update`, [id, actor.id]);
  if (!request) throw invalid('Link expired. Generate a new link.');
  const [existing] = await q.query(
    'select profile_id from telegram_connections where revoked_at is null and (telegram_user_id=$1 or profile_id=$2)',
    [request.pending_user_id, actor.id]);
  if (existing) throw conflict('This account is already linked. Unlink it first.');
  await q.query(
    `insert into telegram_connections(profile_id,telegram_user_id,chat_id,telegram_username)
     values($1,$2,$3,$4) on conflict(profile_id) do update set telegram_user_id=excluded.telegram_user_id,
     chat_id=excluded.chat_id,telegram_username=excluded.telegram_username,linked_at=now(),revoked_at=null`,
    [actor.id, request.pending_user_id, request.pending_chat_id, request.pending_username]);
  await q.query('update telegram_link_tokens set used_at=now() where profile_id=$1 and used_at is null', [actor.id]);
}

export async function unlinkTelegram(q: Queryable, actor: Actor) {
  assertRealActor(actor);
  await q.query('select id from profiles where id=$1 for update', [actor.id]);
  await q.query('update telegram_connections set revoked_at=now() where profile_id=$1 and revoked_at is null', [actor.id]);
  await q.query('update telegram_link_tokens set used_at=now() where profile_id=$1 and used_at is null', [actor.id]);
  await q.query("update telegram_deliveries set status='cancelled' where profile_id=$1 and status='pending'", [actor.id]);
}
