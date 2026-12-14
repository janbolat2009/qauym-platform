import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabase, type Database } from '@/server/db/client';
import { loadActor, type Actor } from '@/server/authz';
import { productionTelegramEnabled, normalizeBotToken } from '@/server/integrations/telegram/config';
import { claimTelegramLink, confirmTelegramLink, createTelegramLink, telegramLinkState, unlinkTelegram } from '@/server/integrations/telegram/link';
import { handleTelegramUpdate } from '@/server/integrations/telegram/commands';
import * as config from '@/server/integrations/telegram/config';
import { enqueueTelegramNotification } from '@/server/integrations/telegram/queue';
import { expectCode } from './helpers';

let db: Database;
async function user(name: string, demo = false) {
  const [p] = await db.query(
    "insert into profiles(display_name,is_demo,onboarded_at,exam_tracks) values($1,$2,now(),array['SAT']) returning id", [name, demo]);
  return (await loadActor(db, p.id))!;
}
async function pair(actor: Actor, tg: string) {
  const token = await db.tx(q => createTelegramLink(q, actor));
  expect(await db.tx(q => claimTelegramLink(q, token, tg, tg, 'test_user'))).toBe(true);
  const { pending } = await telegramLinkState(db, actor);
  await db.tx(q => confirmTelegramLink(q, actor, pending!.id));
  return token;
}
const update = (id: number, userId: number, text: string, type = 'private') => ({
  update_id: id, message: { from: { id: userId }, chat: { id: userId, type }, text },
});

beforeAll(async () => { db = await createDatabase({ pgliteDir: 'memory' }); });
afterAll(async () => { await db?.close(); });

describe('production Telegram integration', () => {
  it('requires explicitly enabled production and never enables demo mode', () => {
    const config = { nodeEnv: 'production', enabled: 'true', demoMode: false,
      databaseUrl: 'postgres://example/db', appUrl: 'https://example.com', sessionSecret: 'x'.repeat(32), token: '1:abc' };
    expect(productionTelegramEnabled(config)).toBe(true);
    expect(productionTelegramEnabled({ ...config, demoMode: true })).toBe(false);
    expect(productionTelegramEnabled({ ...config, nodeEnv: 'development' })).toBe(false);
    expect(productionTelegramEnabled({ ...config, enabled: 'false' })).toBe(false);
    expect(productionTelegramEnabled({ ...config, databaseUrl: undefined })).toBe(false);
    expect(normalizeBotToken('not-a-token')).toBe('');
  });

  it('requires the real profile to explicitly confirm a one-time claim', async () => {
    const a = await user('Telegram real one'), b = await user('Telegram real two');
    const demo = await user('Telegram demo', true);
    await expectCode(db.tx(q => createTelegramLink(q, demo)), 'FORBIDDEN');
    const token = await db.tx(q => createTelegramLink(q, a));
    const [saved] = await db.query('select token_hash from telegram_link_tokens where profile_id=$1', [a.id]);
    expect(saved.token_hash).not.toBe(token);
    expect(await db.tx(q => claimTelegramLink(q, token, '100', '101'))).toBe(false);
    expect(await db.tx(q => claimTelegramLink(q, token, '100', '100', 'actual'))).toBe(true);
    expect(await db.tx(q => claimTelegramLink(q, token, '101', '101'))).toBe(false);
    const state = await telegramLinkState(db, a);
    expect(state.active).toBeNull();
    await expectCode(db.tx(q => confirmTelegramLink(q, b, state.pending!.id)), 'VALIDATION');
    await db.tx(q => confirmTelegramLink(q, a, state.pending!.id));
    expect((await telegramLinkState(db, a)).active?.telegram_user_id).toBe('100');
    expect(await db.tx(q => claimTelegramLink(q, token, '100', '100'))).toBe(false);
    const second = await db.tx(q => createTelegramLink(q, b));
    expect(await db.tx(q => claimTelegramLink(q, second, '100', '100'))).toBe(true);
    const pending = (await telegramLinkState(db, b)).pending!;
    await expectCode(db.tx(q => confirmTelegramLink(q, b, pending.id)), 'CONFLICT');
    await db.tx(q => unlinkTelegram(q, a));
    expect((await telegramLinkState(db, a)).active).toBeNull();
  });

  it('rejects expired link claims and ignores demo or group chats', async () => {
    const a = await user('Telegram expired');
    const token = await db.tx(q => createTelegramLink(q, a));
    await db.query("update telegram_link_tokens set expires_at=now()-interval '1 second' where profile_id=$1", [a.id]);
    expect(await db.tx(q => claimTelegramLink(q, token, '200', '200'))).toBe(false);
    const demo = await user('Telegram forced demo', true);
    await db.query('insert into telegram_connections(profile_id,telegram_user_id,chat_id) values($1,$2,$2)', [demo.id, '200']);
    expect(await handleTelegramUpdate(db, update(2000, 200, '/next', 'group'))).toBeNull();
    const reply = await handleTelegramUpdate(db, update(2001, 200, '/next'));
    expect(reply?.text).toContain('Connect your QAUYM account');
  });

  it('uses active Pod memberships, sends authenticated website links and deduplicates updates', async () => {
    const a = await user('Telegram member');
    await pair(a, '300');
    const [own] = await db.query("insert into pods(exam,number) values('SAT',901) returning id");
    const [other] = await db.query("insert into pods(exam,number) values('SAT',902) returning id");
    await db.query('insert into pod_memberships(pod_id,user_id) values($1,$2)', [own.id, a.id]);
    for (const [pod, title] of [[own.id, 'Visible Pod meeting'], [other.id, 'Private other Pod']]) {
      await db.query(`insert into events(kind,title,audience,pod_id,starts_at,ends_at,meeting_url)
        values('pod_meeting',$1,'pod',$2,now()+interval '1 hour',now()+interval '2 hours','https://meet.google.com/abc-defg-hij')`, [title, pod]);
    }
    const reply = await handleTelegramUpdate(db, update(3001, 300, '/meetings'));
    expect(reply?.text).toContain('Visible Pod meeting');
    expect(reply?.text).not.toContain('Private other Pod');
    expect(reply?.buttons[0].url).toContain('/app/calendar/');
    expect(JSON.stringify(reply)).not.toContain('meet.google.com');
    expect(await handleTelegramUpdate(db, update(3001, 300, '/meetings'))).toBeNull();
    await db.query('update pod_memberships set left_at=now() where pod_id=$1 and user_id=$2', [own.id, a.id]);
    expect((await handleTelegramUpdate(db, update(3002, 300, '/next')))?.text).toContain('No upcoming');
  });

  it('queues a single meeting notification for a real linked user, respects preferences and revokes pending delivery', async () => {
    const a = await user('Telegram notifications');
    await pair(a, '400');
    const demo = await user('Telegram demo notifications', true);
    await db.query('insert into telegram_connections(profile_id,telegram_user_id,chat_id) values($1,$2,$2)', [demo.id, '401']);
    const n = { kind: 'meeting_new', title: 'Meeting', link: '/app/calendar/00000000-0000-0000-0000-000000000001', dedupeKey: 'test-meeting' };
    const spy = vi.spyOn(config, 'telegramEnabled').mockReturnValue(true);
    try {
      await enqueueTelegramNotification(db, a.id, n);
      await enqueueTelegramNotification(db, a.id, n);
      await enqueueTelegramNotification(db, demo.id, n);
      await db.query('update profiles set notify_meetings=false where id=$1', [a.id]);
      await enqueueTelegramNotification(db, a.id, { ...n, dedupeKey: 'test-disabled' });
      const rows = await db.query('select profile_id,status from telegram_deliveries order by id');
      expect(rows).toEqual([{ profile_id: a.id, status: 'pending' }]);
      await db.tx(q => unlinkTelegram(q, a));
      const [row] = await db.query('select status from telegram_deliveries where profile_id=$1', [a.id]);
      expect(row.status).toBe('cancelled');
    } finally { spy.mockRestore(); }
  });
});
