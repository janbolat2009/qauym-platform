import { z } from 'zod';
import type { Database, Queryable, Row } from '../db/client';
import { canManagePod, isOps, type Actor } from '../authz';
import { forbidden, invalid, notFound } from '../errors';
import { audit, rateLimit } from '../platform';
import { parse, text } from '../validation';

// ───────────── Chat ─────────────
export function canAccessChannel(a: Actor, ch: { kind: string; pod_id: string | null; archived_at: Date | null }) {
  if (ch.archived_at) return false;
  if (ch.kind === 'community') return true;
  return Boolean(ch.pod_id && (a.memberPodIds.includes(ch.pod_id) || canManagePod(a, ch.pod_id)));
}

async function loadChannel(q: Queryable, a: Actor, channelId: string) {
  const [ch] = await q.query(`select * from chat_channels where id=$1`, [channelId]);
  if (!ch || !canAccessChannel(a, ch)) throw forbidden('Нет доступа к этому чату');
  return ch;
}

export async function myChannels(q: Queryable, a: Actor) {
  const podIds = [...new Set([...a.memberPodIds, ...a.mentorPodIds])];
  return q.query(
    `select c.id, c.kind, c.title, c.pod_id,
            (select count(*)::int from messages m where m.channel_id = c.id and m.deleted_at is null and m.author_id <> $1
               and m.created_at > coalesce((select last_read_at from read_state rs where rs.channel_id = c.id and rs.user_id = $1), 'epoch')) as unread,
            (select max(created_at) from messages m where m.channel_id = c.id) as last_at
       from chat_channels c
      where c.archived_at is null and (c.kind = 'community' or c.pod_id = any($2::uuid[]))
      order by c.kind, c.title`,
    [a.id, podIds],
  );
}

export interface ChatMessage { id: string; clientId: string; authorId: string; authorName: string; avatarUrl: string | null; body: string; createdAt: string }

const mapMsg = (r: Row): ChatMessage => ({
  id: r.id, clientId: r.client_id, authorId: r.author_id, authorName: r.display_name, avatarUrl: r.avatar_url, body: r.body,
  createdAt: new Date(r.created_at).toISOString(),
});

/**
 * History page. Read under RLS (`asUser`) in addition to the explicit check:
 * the database refuses rows of channels the user can no longer access.
 */
export async function channelHistory(db: Database, a: Actor, channelId: string, before?: string, limit = 40) {
  await loadChannel(db, a, channelId);
  const rows = await db.asUser(a.id, (q) =>
    q.query(
      `select m.*, p.display_name, p.avatar_url from messages m join profiles p on p.id = m.author_id
        where m.channel_id = $1 and m.deleted_at is null and ($2::timestamptz is null or m.created_at < $2::timestamptz)
        order by m.created_at desc limit $3`,
      [channelId, before ?? null, limit],
    ),
  );
  return rows.reverse().map(mapMsg);
}

export async function messagesSince(db: Database, a: Actor, channelId: string, afterIso: string) {
  await loadChannel(db, a, channelId);
  const rows = await db.asUser(a.id, (q) =>
    q.query(
      `select m.*, p.display_name, p.avatar_url from messages m join profiles p on p.id = m.author_id
        where m.channel_id = $1 and m.deleted_at is null and m.created_at > $2::timestamptz order by m.created_at limit 100`,
      [channelId, afterIso],
    ),
  );
  return rows.map(mapMsg);
}

/** Idempotent by (author, client_id): a retried send never duplicates the message. */
export async function sendMessage(q: Queryable, a: Actor, channelId: string, clientId: string, body: string) {
  await loadChannel(q, a, channelId);
  const d = parse(z.object({ clientId: z.string().uuid(), body: text(1, 2000, 'Сообщение') }), { clientId, body });
  await rateLimit(q, 'chat', a.id, 20, 60);
  await q.query(
    `insert into messages (channel_id, author_id, client_id, body) values ($1,$2,$3,$4)
     on conflict (author_id, client_id) do nothing`,
    [channelId, a.id, d.clientId, d.body],
  );
  const [m] = await q.query(
    `select m.*, p.display_name, p.avatar_url from messages m join profiles p on p.id=m.author_id where m.author_id=$1 and m.client_id=$2`,
    [a.id, d.clientId],
  );
  await markRead(q, a, channelId);
  return mapMsg(m);
}

export async function markRead(q: Queryable, a: Actor, channelId: string) {
  await q.query(
    `insert into read_state (channel_id, user_id, last_read_at) values ($1,$2,now())
     on conflict (channel_id, user_id) do update set last_read_at = now()`,
    [channelId, a.id],
  );
}

export async function deleteMessage(q: Queryable, a: Actor, messageId: string) {
  const [m] = await q.query(`select m.*, c.pod_id from messages m join chat_channels c on c.id=m.channel_id where m.id=$1`, [messageId]);
  if (!m) throw notFound();
  const moderator = isOps(a) || (m.pod_id && canManagePod(a, m.pod_id));
  if (m.author_id !== a.id && !moderator) throw forbidden();
  await q.query(`update messages set deleted_at = now() where id=$1`, [messageId]);
  if (m.author_id !== a.id) await audit(q, a.id, 'chat.moderate_delete', { type: 'message', id: messageId });
}

// ───────────── Q&A ─────────────
function qaVisible(a: Actor, t: { audience: string; pod_id: string | null; author_id: string }) {
  if (t.audience === 'all') return true;
  return t.author_id === a.id || Boolean(t.pod_id && (a.memberPodIds.includes(t.pod_id) || canManagePod(a, t.pod_id)));
}

export async function listThreads(q: Queryable, a: Actor, f: { exam?: string; search?: string; status?: string }) {
  const podIds = [...new Set([...a.memberPodIds, ...a.mentorPodIds])];
  const term = (f.search ?? '').trim().slice(0, 80).replace(/[%_\\]/g, '');
  return q.query(
    `select t.id, t.exam, t.topic, t.title, t.status, t.created_at, t.audience, p.display_name as author,
            (select count(*)::int from qa_answers x where x.thread_id = t.id and x.hidden_at is null) as answers
       from qa_threads t join profiles p on p.id = t.author_id
      where t.hidden_at is null
        and (t.audience = 'all' or t.pod_id = any($1::uuid[]) or t.author_id = $2 or $3)
        and ($4::text is null or t.exam = $4) and ($5::text is null or t.status = $5)
        and ($6 = '' or t.title ilike '%' || $6 || '%' or t.body ilike '%' || $6 || '%' or t.topic ilike '%' || $6 || '%')
      order by t.created_at desc limit 50`,
    [podIds, a.id, isOps(a), f.exam || null, f.status || null, term],
  );
}

export async function getThread(q: Queryable, a: Actor, id: string) {
  const [t] = await q.query(
    `select t.*, p.display_name as author_name from qa_threads t join profiles p on p.id=t.author_id where t.id=$1`, [id]);
  if (!t || (t.hidden_at && !isOps(a)) || !qaVisible(a, t)) throw notFound('Вопрос не найден');
  const answers = await q.query(
    `select x.*, p.display_name as author_name from qa_answers x join profiles p on p.id=x.author_id
      where x.thread_id=$1 and (x.hidden_at is null or $2) order by x.created_at`,
    [id, isOps(a)],
  );
  const moderator = isOps(a) || Boolean(t.pod_id && canManagePod(a, t.pod_id));
  return { thread: t, answers, canAccept: t.author_id === a.id || moderator, moderator };
}

const threadSchema = z.object({
  exam: z.enum(['SAT', 'IELTS', 'AP', 'NUET', 'GENERAL']),
  topic: z.string().trim().max(80).default(''),
  title: text(3, 160, 'Заголовок'),
  body: text(1, 6000, 'Текст вопроса'),
  podId: z.string().uuid().optional().or(z.literal('')),
});

export async function createThread(q: Queryable, a: Actor, input: z.input<typeof threadSchema>) {
  const d = parse(threadSchema, input);
  await rateLimit(q, 'qa', a.id, 10, 3600);
  if (d.podId && !a.memberPodIds.includes(d.podId) && !canManagePod(a, d.podId)) throw forbidden('Можно публиковать только в своём Pod');
  const [t] = await q.query(
    `insert into qa_threads (exam, topic, title, body, author_id, audience, pod_id) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [d.exam, d.topic, d.title, d.body, a.id, d.podId ? 'pod' : 'all', d.podId || null],
  );
  return t.id as string;
}

export async function answerThread(q: Queryable, a: Actor, threadId: string, body: string) {
  await q.query(`select id from qa_threads where id=$1 for update`, [threadId]);
  const { thread } = await getThread(q, a, threadId);
  if (thread.hidden_at) throw notFound('Вопрос не найден');
  const b = parse(text(1, 6000, 'Ответ'), body);
  await rateLimit(q, 'qa', a.id, 30, 3600);
  await q.query(`insert into qa_answers (thread_id, author_id, body) values ($1,$2,$3)`, [threadId, a.id, b]);
}

export async function editOwn(q: Queryable, a: Actor, kind: 'thread' | 'answer', id: string, body: string) {
  const b = parse(text(1, 6000, 'Текст'), body);
  if (kind === 'answer') {
    const [answer] = await q.query(`select thread_id from qa_answers where id=$1 and author_id=$2`, [id, a.id]);
    if (!answer) throw forbidden('Редактировать можно только свой текст');
    const { thread } = await getThread(q, a, answer.thread_id);
    if (thread.hidden_at) throw notFound('Вопрос не найден');
  } else {
    await getThread(q, a, id);
  }
  const table = kind === 'thread' ? 'qa_threads' : 'qa_answers';
  const r = await q.query(`update ${table} set body=$3, edited_at=now() where id=$1 and author_id=$2 and hidden_at is null returning id`, [id, a.id, b]);
  if (!r.length) throw forbidden('Редактировать можно только свой текст');
}

export async function acceptAnswer(q: Queryable, a: Actor, threadId: string, answerId: string) {
  // Serialize with moderation of this discussion so a hidden answer can't become the solution.
  await q.query(`select id from qa_threads where id=$1 for update`, [threadId]);
  const { thread, canAccept } = await getThread(q, a, threadId);
  if (!canAccept || thread.hidden_at) throw forbidden();
  const [ans] = await q.query(`select 1 from qa_answers where id=$1 and thread_id=$2 and hidden_at is null`, [answerId, threadId]);
  if (!ans) throw invalid('Ответ не найден');
  await q.query(`update qa_threads set status='solved', accepted_answer_id=$2 where id=$1`, [thread.id, answerId]);
}

export async function hideQa(q: Queryable, a: Actor, kind: 'thread' | 'answer', id: string, reason: string) {
  const [t] = kind === 'thread'
    ? await q.query(`select id, pod_id from qa_threads where id=$1 for update`, [id])
    : await q.query(`select t.id, t.pod_id from qa_answers x join qa_threads t on t.id=x.thread_id where x.id=$1 for update of t`, [id]);
  if (!t) throw notFound();
  if (!(isOps(a) || (t.pod_id && canManagePod(a, t.pod_id)))) throw forbidden();
  const hidden = await q.query(
    `update ${kind === 'thread' ? 'qa_threads' : 'qa_answers'} set hidden_at=now(), hidden_by=$2 where id=$1 and hidden_at is null returning id`, [id, a.id]);
  if (!hidden.length) return;
  if (kind === 'answer') {
    await q.query(`update qa_threads set accepted_answer_id=null, status='open' where id=$1 and accepted_answer_id=$2`, [t.id, id]);
  }
  await audit(q, a.id, 'qa.hide', { type: kind, id }, { reason });
}
