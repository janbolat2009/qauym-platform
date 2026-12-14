import { z } from 'zod';
import type { Database, Queryable } from '../db/client';
import { can, canManagePod, isOps, type Actor } from '../authz';
import { forbidden, invalid, notFound } from '../errors';
import { audit, notify, rateLimit } from '../platform';
import { parse, text } from '../validation';

// ───────────── Help requests (to the Pod mentor) ─────────────
export async function createHelpRequest(q: Queryable, a: Actor, input: { podId: string; description: string; assignmentId?: string }) {
  const d = parse(z.object({ podId: z.string().uuid('Выберите Pod'), description: text(1, 4000, 'Описание'), assignmentId: z.string().uuid().optional() }), input);
  if (!a.memberPodIds.includes(d.podId)) throw forbidden('Запрос можно отправить только в свой Pod');
  await rateLimit(q, 'help', a.id, 10, 3600);
  if (d.assignmentId) {
    const [r] = await q.query(`select 1 from assignment_recipients r join assignments x on x.id=r.assignment_id where r.assignment_id=$1 and r.user_id=$2 and x.pod_id=$3`, [d.assignmentId, a.id, d.podId]);
    if (!r) throw invalid('Задание не относится к этому Pod');
  }
  const [h] = await q.query(
    `insert into help_requests (pod_id, user_id, assignment_id, description) values ($1,$2,$3,$4) returning id`,
    [d.podId, a.id, d.assignmentId ?? null, d.description]);
  const [m] = await q.query(`select mentor_id from mentor_assignments where pod_id=$1 and ended_at is null`, [d.podId]);
  if (m) await notify(q, [m.mentor_id], { kind: 'help_request', title: `${a.displayName}: нужна помощь`, body: d.description.slice(0, 120), link: `/app/help/requests/${h.id}` });
  return h.id as string;
}

export async function getHelpRequest(db: Database, a: Actor, id: string) {
  // RLS-enforced read: author, active mentor of the Pod, Operations.
  const [h] = await db.asUser(a.id, (q) => q.query(`select * from help_requests where id=$1`, [id]));
  if (!h) throw notFound('Запрос не найден');
  const [meta] = await db.query(
    `select p.display_name as author, po.exam, po.number, asg.title as assignment_title
       from help_requests h join profiles p on p.id = h.user_id join pods po on po.id = h.pod_id
       left join assignments asg on asg.id = h.assignment_id where h.id=$1`, [id]);
  const replies = await db.asUser(a.id, (q) => q.query(
    `select r.*, p.display_name from help_request_replies r join profiles p on p.id = r.author_id where r.help_request_id=$1 order by r.created_at`, [id]));
  return { request: { ...h, ...meta }, replies, canReply: h.user_id === a.id || canManagePod(a, h.pod_id), isAuthor: h.user_id === a.id };
}

export async function replyHelp(db: Database, q: Queryable, a: Actor, id: string, body: string) {
  const { request, canReply } = await getHelpRequest(db, a, id);
  if (!canReply) throw forbidden();
  if (request.status === 'resolved') throw invalid('Запрос уже закрыт');
  await q.query(`insert into help_request_replies (help_request_id, author_id, body) values ($1,$2,$3)`, [id, a.id, parse(text(1, 4000, 'Ответ'), body)]);
  if (request.user_id !== a.id) await notify(q, [request.user_id], { kind: 'help_reply', title: 'Ответ на ваш запрос помощи', link: `/app/help/requests/${id}` });
}

/** The participant closes the request once help was received (mentor/Ops may close too). */
export async function resolveHelp(db: Database, q: Queryable, a: Actor, id: string) {
  const { request, canReply } = await getHelpRequest(db, a, id);
  if (!canReply) throw forbidden();
  await q.query(`update help_requests set status='resolved', resolved_at=now() where id=$1 and status='open'`, [request.id]);
}

export async function myHelpRequests(q: Queryable, a: Actor) {
  return q.query(
    `select h.*, po.exam, po.number, asg.title as assignment_title from help_requests h join pods po on po.id=h.pod_id
       left join assignments asg on asg.id=h.assignment_id where h.user_id=$1 order by h.created_at desc limit 50`, [a.id]);
}

export async function podHelpRequests(q: Queryable, a: Actor, podId: string) {
  if (!canManagePod(a, podId)) throw forbidden();
  return q.query(
    `select h.*, p.display_name as author, asg.title as assignment_title from help_requests h join profiles p on p.id=h.user_id
       left join assignments asg on asg.id=h.assignment_id where h.pod_id=$1 order by (h.status='open') desc, h.created_at desc limit 100`, [podId]);
}

// ───────────── Pod feedback (confidential, for Operations) ─────────────
export async function leaveFeedback(q: Queryable, a: Actor, input: { podId: string; rating?: number; body: string }) {
  const d = parse(z.object({ podId: z.string().uuid('Выберите Pod'), rating: z.coerce.number().int().min(1).max(5).optional(), body: text(1, 4000, 'Отзыв') }), input);
  const [m] = await q.query(`select 1 from pod_memberships where pod_id=$1 and user_id=$2`, [d.podId, a.id]);
  if (!m) throw forbidden('Отзыв можно оставить только о Pod, в котором вы состояли');
  await rateLimit(q, 'feedback', a.id, 5, 3600);
  await q.query(`insert into pod_feedback (pod_id, user_id, rating, body) values ($1,$2,$3,$4)`, [d.podId, a.id, d.rating ?? null, d.body]);
}

export async function myFeedback(db: Database, a: Actor) {
  return db.asUser(a.id, (q) => q.query(
    `select f.*, p.exam, p.number from pod_feedback f join pods p on p.id=f.pod_id where f.user_id=$1 order by f.created_at desc`, [a.id]));
}

export async function feedbackForOps(db: Database, a: Actor, archived: boolean) {
  if (!can(a, 'ops.feedback.read')) throw forbidden();
  return db.asUser(a.id, (q) => q.query(
    `select f.*, p.exam, p.number, pr.display_name as author from pod_feedback f join pods p on p.id=f.pod_id
       join profiles pr on pr.id=f.user_id where ${archived ? 'f.archived_at is not null' : 'f.archived_at is null'}
      order by f.created_at desc limit 200`));
}

export async function archiveFeedback(q: Queryable, a: Actor, id: string) {
  if (!can(a, 'ops.feedback.archive')) throw forbidden();
  await q.query(`update pod_feedback set archived_at=now() where id=$1 and archived_at is null`, [id]);
  await audit(q, a.id, 'feedback.archive', { type: 'pod_feedback', id });
}

// ───────────── Support tickets ─────────────
export const TICKET_STATUS: Record<string, string> = { open: 'Открыто', in_progress: 'В работе', waiting: 'Ожидает ответа', resolved: 'Решено' };
export const TICKET_CATEGORY: Record<string, string> = { study: 'По учёбе', pod: 'По работе Pod', technical: 'Техническая проблема' };

const queueFor = (category: string) => (category === 'technical' ? 'technical' : 'operations');

export function canWorkQueue(a: Actor, queue: string) {
  return queue === 'technical' ? can(a, 'support.queue.technical') : can(a, 'support.queue.operations');
}

export async function createTicket(q: Queryable, a: Actor, input: { category: string; subject: string; body: string }) {
  const d = parse(z.object({ category: z.enum(['study', 'pod', 'technical'], { message: 'Выберите категорию' }), subject: text(3, 160, 'Тема'), body: text(1, 4000, 'Описание') }), input);
  await rateLimit(q, 'ticket', a.id, 5, 3600);
  const [t] = await q.query(
    `insert into support_tickets (user_id, category, queue, subject) values ($1,$2,$3,$4) returning id, number`,
    [a.id, d.category, queueFor(d.category), d.subject]);
  await q.query(`insert into ticket_messages (ticket_id, author_id, body) values ($1,$2,$3)`, [t.id, a.id, d.body]);
  return t as { id: string; number: number };
}

export async function getTicket(db: Database, a: Actor, id: string) {
  const [t] = await db.asUser(a.id, (q) => q.query(`select * from support_tickets where id=$1`, [id]));
  if (!t) throw notFound('Обращение не найдено');
  const [meta] = await db.query(
    `select p.display_name as author, ag.display_name as assignee from support_tickets t join profiles p on p.id=t.user_id
       left join profiles ag on ag.id=t.assignee_id where t.id=$1`, [id]);
  const messages = await db.asUser(a.id, (q) => q.query(
    `select m.*, p.display_name from ticket_messages m join profiles p on p.id=m.author_id where m.ticket_id=$1 order by m.created_at`, [id]));
  return { ticket: { ...t, ...meta }, messages, isAgent: canWorkQueue(a, t.queue) || t.assignee_id === a.id, isOwner: t.user_id === a.id };
}

export async function replyTicket(db: Database, q: Queryable, a: Actor, id: string, body: string) {
  const { ticket, isAgent, isOwner } = await getTicket(db, a, id);
  if (!isAgent && !isOwner) throw forbidden();
  await rateLimit(q, 'ticket_reply', a.id, 30, 3600);
  await q.query(`insert into ticket_messages (ticket_id, author_id, body) values ($1,$2,$3)`, [id, a.id, parse(text(1, 4000, 'Сообщение'), body)]);
  const status = isAgent && !isOwner ? 'waiting' : ticket.status === 'resolved' ? 'open' : ticket.status === 'waiting' ? 'in_progress' : ticket.status;
  await q.query(`update support_tickets set status=$2, updated_at=now(), resolved_at = null where id=$1`, [id, status]);
  if (isAgent && !isOwner) {
    await notify(q, [ticket.user_id], { kind: 'ticket_reply', title: `Ответ по обращению №${ticket.number}`, link: `/app/help/tickets/${id}` });
  }
}

export async function updateTicket(db: Database, q: Queryable, a: Actor, id: string, patch: { status?: string; assignToMe?: boolean }) {
  const { ticket, isAgent, isOwner } = await getTicket(db, a, id);
  if (patch.status === 'resolved' && isOwner) {
    await q.query(`update support_tickets set status='resolved', resolved_at=now(), updated_at=now() where id=$1`, [id]);
    return;
  }
  if (!isAgent) throw forbidden();
  if (patch.status && !TICKET_STATUS[patch.status]) throw invalid('Неизвестный статус');
  await q.query(
    `update support_tickets set status = coalesce($2, status), assignee_id = case when $3 then $4::uuid else assignee_id end,
            updated_at = now(), resolved_at = case when $2 = 'resolved' then now() else resolved_at end where id=$1`,
    [id, patch.status ?? null, Boolean(patch.assignToMe), a.id]);
  await audit(q, a.id, 'ticket.update', { type: 'ticket', id }, patch);
  if (patch.status && patch.status !== ticket.status) {
    await notify(q, [ticket.user_id], { kind: 'ticket_status', title: `Обращение №${ticket.number}: ${TICKET_STATUS[patch.status]}`, link: `/app/help/tickets/${id}` });
  }
}

export async function myTickets(q: Queryable, a: Actor) {
  return q.query(`select * from support_tickets where user_id=$1 order by updated_at desc limit 50`, [a.id]);
}

/** Agents see only queues they are permitted to work, plus tickets assigned to them. */
export async function agentQueue(q: Queryable, a: Actor, status?: string) {
  const queues = ['operations', 'technical'].filter((x) => canWorkQueue(a, x));
  if (!queues.length) throw forbidden();
  return q.query(
    `select t.*, p.display_name as author, ag.display_name as assignee from support_tickets t join profiles p on p.id=t.user_id
       left join profiles ag on ag.id=t.assignee_id
      where (t.queue = any($1::text[]) or t.assignee_id = $2) and ($3::text is null or t.status = $3)
      order by (t.status='resolved'), t.updated_at desc limit 200`,
    [queues, a.id, status || null]);
}

export const isSupportStaff = (a: Actor) => canWorkQueue(a, 'operations') || canWorkQueue(a, 'technical') || isOps(a);
