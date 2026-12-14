import { z } from 'zod';
import type { Queryable } from '../db/client';
import { assertCan, assertCanViewPod, canInspectPods, isOps, type Actor } from '../authz';
import { conflict, invalid, isUniqueViolation, notFound } from '../errors';
import { audit, notify } from '../platform';
import { exam, parse, uuid } from '../validation';

export const podName = (p: { exam: string; number: number }) => `${p.exam} Pod ${p.number}`;

export interface PodSummary {
  id: string;
  exam: string;
  number: number;
  name: string;
  description: string | null;
  mentor: { id: string; name: string; avatarUrl: string | null } | null;
  memberCount: number;
  myRole: 'member' | 'mentor' | 'staff';
  archived: boolean;
}

export async function podsForActor(q: Queryable, a: Actor, opts: { all?: boolean; podId?: string } = {}): Promise<PodSummary[]> {
  if (opts.all) assertCan(a, 'ops.pods.view');
  const ids = [...new Set([...a.memberPodIds, ...a.mentorPodIds])];
  const visibleIds = opts.podId ? (opts.all || ids.includes(opts.podId) ? [opts.podId] : []) : ids;
  const unfiltered = opts.all && !opts.podId;
  if (!unfiltered && !visibleIds.length) return [];
  const rows = await q.query(
    `select p.*, ma.mentor_id, mp.display_name as mentor_name, mp.avatar_url as mentor_avatar,
            (select count(*)::int from pod_memberships pm where pm.pod_id = p.id and pm.left_at is null) as member_count
       from pods p
       left join mentor_assignments ma on ma.pod_id = p.id and ma.ended_at is null
       left join profiles mp on mp.id = ma.mentor_id
      where ${unfiltered ? 'true' : 'p.id = any($1::uuid[])'}
      order by p.archived_at nulls first, p.exam, p.number`,
    unfiltered ? [] : [visibleIds],
  );
  return rows.map((r) => ({
    id: r.id,
    exam: r.exam,
    number: r.number,
    name: podName(r),
    description: r.description,
    mentor: r.mentor_id ? { id: r.mentor_id, name: r.mentor_name, avatarUrl: r.mentor_avatar } : null,
    memberCount: r.member_count,
    myRole: a.mentorPodIds.includes(r.id) ? 'mentor' : a.memberPodIds.includes(r.id) ? 'member' : 'staff',
    archived: Boolean(r.archived_at),
  }));
}

export async function getPod(q: Queryable, a: Actor, podId: string) {
  assertCanViewPod(a, podId);
  const [p] = await podsForActor(q, a, { all: canInspectPods(a), podId });
  if (!p) throw notFound('Pod не найден');
  return p;
}

export async function podRoster(q: Queryable, podId: string) {
  return q.query<{ user_id: string; display_name: string; avatar_url: string | null; joined_at: Date }>(
    `select pm.user_id, pr.display_name, pr.avatar_url, pm.joined_at
       from pod_memberships pm join profiles pr on pr.id = pm.user_id
      where pm.pod_id = $1 and pm.left_at is null order by pr.display_name`,
    [podId],
  );
}

// ───────────── Operations: Pod management ─────────────

export async function createPod(q: Queryable, a: Actor, input: { exam: string; number: number; description?: string }) {
  assertCan(a, 'ops.pods.manage');
  const d = parse(z.object({
    exam,
    number: z.coerce.number().int().min(1, 'Номер от 1').max(999),
    description: z.string().trim().max(500).optional(),
  }), input);
  const [dup] = await q.query(`select 1 from pods where exam = $1 and number = $2`, [d.exam, d.number]);
  if (dup) throw conflict(`${d.exam} Pod ${d.number} уже существует`);
  try {
    const [pod] = await q.query(
      `insert into pods (exam, number, description, created_by) values ($1,$2,$3,$4) returning *`,
      [d.exam, d.number, d.description || null, a.id],
    );
    await q.query(`insert into chat_channels (kind, pod_id, title) values ('pod', $1, $2)`, [pod.id, `Чат ${podName(pod)}`]);
    await q.query(`insert into rating_seasons (scope, pod_id, title, started_by) values ('pod', $1, 'Сезон 1', $2)`, [pod.id, a.id]);
    await audit(q, a.id, 'pod.create', { type: 'pod', id: pod.id }, { exam: d.exam, number: d.number });
    return pod;
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict(`${d.exam} Pod ${d.number} уже существует`);
    throw e;
  }
}

/** Soft delete: the Pod leaves active work, history (submissions, reports, ratings) stays intact. */
export async function archivePod(q: Queryable, a: Actor, podId: string, reason: string) {
  assertCan(a, 'ops.pods.manage');
  if (!reason.trim()) throw invalid('Укажите причину архивации');
  const [p] = await q.query(
    `update pods set archived_at = now(), archived_by = $2, archive_reason = $3 where id = $1 and archived_at is null returning id`,
    [podId, a.id, reason.trim().slice(0, 500)],
  );
  if (!p) throw notFound('Pod не найден или уже в архиве');
  await q.query(`update pod_memberships set left_at = now(), leave_reason = 'Pod архивирован', removed_by = $2 where pod_id = $1 and left_at is null`, [podId, a.id]);
  await q.query(`update mentor_assignments set ended_at = now(), end_reason = 'Pod архивирован', ended_by = $2 where pod_id = $1 and ended_at is null`, [podId, a.id]);
  await q.query(`update chat_channels set archived_at = now() where pod_id = $1`, [podId]);
  await q.query(`update rating_seasons set ended_at = now() where pod_id = $1 and ended_at is null`, [podId]);
  await audit(q, a.id, 'pod.archive', { type: 'pod', id: podId }, { reason });
}

export async function addMember(q: Queryable, a: Actor, podId: string, userId: string, reason: string) {
  assertCan(a, 'ops.pods.members.manage');
  parse(uuid, userId);
  if (a.id === userId && !isOps(a)) throw invalid('Назначение себя в Pod выполняет Admin');
  const [person] = await q.query(`select is_demo from profiles where id=$1 and onboarded_at is not null`, [userId]);
  if (!person || Boolean(person.is_demo) !== a.isDemo) throw notFound('Участник не найден');
  const [pod] = await q.query(`select * from pods where id = $1 and archived_at is null`, [podId]);
  if (!pod) throw notFound('Pod не найден');
  const [dup] = await q.query(`select 1 from pod_memberships where pod_id=$1 and user_id=$2 and left_at is null`, [podId, userId]);
  if (dup) throw conflict('Участник уже состоит в этом Pod');
  await q.query(
    `insert into pod_memberships (pod_id, user_id, join_reason, added_by) values ($1,$2,$3,$4)`,
    [podId, userId, reason.trim() || 'Назначение Operations', a.id],
  );
  await audit(q, a.id, 'pod.member.add', { type: 'pod', id: podId }, { userId, reason });
  await notify(q, [userId], { kind: 'pod_assigned', title: `Вы добавлены в ${podName(pod)}`, link: `/app/pods/${podId}` });
}

export async function removeMember(q: Queryable, a: Actor, podId: string, userId: string, reason: string) {
  assertCan(a, 'ops.pods.members.manage');
  if (a.id === userId && !isOps(a)) throw invalid('Изменение своего состава выполняет Admin');
  if (!reason.trim()) throw invalid('Укажите причину');
  const [m] = await q.query(
    `update pod_memberships set left_at = now(), leave_reason = $3, removed_by = $4
      where pod_id = $1 and user_id = $2 and left_at is null returning id`,
    [podId, userId, reason.trim(), a.id],
  );
  if (!m) throw notFound('Участник не состоит в этом Pod');
  await audit(q, a.id, 'pod.member.remove', { type: 'pod', id: podId }, { userId, reason });
}

/** Moves a participant between two chosen Pods. Every other membership stays untouched. */
export async function transferMember(q: Queryable, a: Actor, fromPodId: string, toPodId: string, userId: string, reason: string) {
  assertCan(a, 'ops.pods.members.manage');
  if (fromPodId === toPodId) throw invalid('Выберите другой Pod');
  if (!reason.trim()) throw invalid('Укажите причину перевода');
  await removeMember(q, a, fromPodId, userId, `Перевод: ${reason}`);
  await addMember(q, a, toPodId, userId, `Перевод: ${reason}`);
  await audit(q, a.id, 'pod.member.transfer', { type: 'profile', id: userId }, { fromPodId, toPodId, reason });
}

export async function assignMentor(q: Queryable, a: Actor, podId: string, mentorId: string, reason: string) {
  assertCan(a, 'ops.pods.manage');
  parse(uuid, mentorId);
  const [pod] = await q.query(`select * from pods where id = $1 and archived_at is null`, [podId]);
  if (!pod) throw notFound('Pod не найден');
  const [current] = await q.query(`select mentor_id from mentor_assignments where pod_id=$1 and ended_at is null`, [podId]);
  if (current?.mentor_id === mentorId) throw conflict('Этот ментор уже назначен');
  if (current) {
    await q.query(
      `update mentor_assignments set ended_at = now(), end_reason = $2, ended_by = $3 where pod_id = $1 and ended_at is null`,
      [podId, `Замена: ${reason || 'без комментария'}`, a.id],
    );
  }
  await q.query(
    `insert into mentor_assignments (pod_id, mentor_id, reason, assigned_by) values ($1,$2,$3,$4)`,
    [podId, mentorId, reason.trim() || null, a.id],
  );
  await audit(q, a.id, current ? 'pod.mentor.replace' : 'pod.mentor.assign', { type: 'pod', id: podId },
    { mentorId, previous: current?.mentor_id ?? null, reason });
  await notify(q, [mentorId], { kind: 'mentor_assigned', title: `Вы назначены ментором ${podName(pod)}`, link: `/app/mentor/${podId}` });
}

export async function endMentor(q: Queryable, a: Actor, podId: string, reason: string) {
  assertCan(a, 'ops.pods.manage');
  const [prev] = await q.query(
    `update mentor_assignments set ended_at = now(), end_reason = $2, ended_by = $3
      where pod_id = $1 and ended_at is null returning mentor_id`,
    [podId, reason.trim() || 'Снят Operations', a.id],
  );
  if (!prev) throw notFound('У Pod нет активного ментора');
  await audit(q, a.id, 'pod.mentor.end', { type: 'pod', id: podId }, { mentorId: prev.mentor_id, reason });
}

export async function podHistory(q: Queryable, a: Actor, podId: string) {
  assertCan(a, 'ops.pods.view');
  return q.query(
    `select 'member' as kind, pm.user_id, pr.display_name, pm.joined_at as started_at, pm.left_at as ended_at,
            pm.join_reason as reason, pm.leave_reason as end_reason
       from pod_memberships pm join profiles pr on pr.id = pm.user_id where pm.pod_id = $1
     union all
     select 'mentor', ma.mentor_id, pr.display_name, ma.started_at, ma.ended_at, ma.reason, ma.end_reason
       from mentor_assignments ma join profiles pr on pr.id = ma.mentor_id where ma.pod_id = $1
     order by started_at desc`,
    [podId],
  );
}

/** Read-only operational analytics. Deliberately does not confer mentor mutation rights. */
export async function podOperationalAnalytics(q: Queryable, a: Actor, podId: string) {
  assertCan(a, 'ops.pods.view');
  const [pod] = await q.query<{ exam: string }>('select exam from pods where id=$1', [podId]);
  if (!pod) throw notFound('Pod не найден');
  return q.query<{ user_id: string; display_name: string; assigned: number; submitted: number; overdue: number; present: number; absent: number; help_open: number; answers: number; correct: number }>(
    `select p.id as user_id, p.display_name,
      (select count(*)::int from assignment_recipients ar join assignments x on x.id=ar.assignment_id where ar.user_id=p.id and x.pod_id=$1) as assigned,
      (select count(*)::int from submissions s join assignments x on x.id=s.assignment_id where s.user_id=p.id and x.pod_id=$1) as submitted,
      (select count(*)::int from assignment_recipients ar join assignments x on x.id=ar.assignment_id where ar.user_id=p.id and x.pod_id=$1 and x.status='open' and x.due_at<now() and not exists(select 1 from submissions s where s.assignment_id=x.id and s.user_id=p.id)) as overdue,
      (select count(*)::int from attendance at join events e on e.id=at.event_id where at.user_id=p.id and e.pod_id=$1 and at.status='present') as present,
      (select count(*)::int from attendance at join events e on e.id=at.event_id where at.user_id=p.id and e.pod_id=$1 and at.status='absent') as absent,
      (select count(*)::int from help_requests h where h.pod_id=$1 and h.user_id=p.id and h.status='open') as help_open,
      (select count(*)::int from attempts t where t.user_id=p.id and t.exam=$2) as answers,
      (select count(*)::int from attempts t where t.user_id=p.id and t.exam=$2 and t.is_correct) as correct
    from pod_memberships pm join profiles p on p.id=pm.user_id
    where pm.pod_id=$1 and pm.left_at is null order by p.display_name`, [podId, pod.exam]);
}

export async function searchPeople(q: Queryable, term: string, limit = 20) {
  return q.query<{ id: string; display_name: string; avatar_url: string | null }>(
    `select id, display_name, avatar_url from profiles
      where onboarded_at is not null and ($1 = '' or display_name ilike '%' || $1 || '%')
      order by display_name limit $2`,
    [term.trim().slice(0, 60).replace(/[%_\\]/g, ''), limit],
  );
}

export async function participantDirectory(q: Queryable, a: Actor, term: string, unassigned: boolean) {
  assertCan(a, 'ops.pods.view');
  return q.query<{ id: string; display_name: string; avatar_url: string | null; pods: { id: string; name: string }[] }>(
    `select p.id, p.display_name, p.avatar_url,
       coalesce((select jsonb_agg(jsonb_build_object('id',po.id,'name',po.exam || ' Pod ' || po.number) order by po.exam,po.number)
         from pod_memberships pm join pods po on po.id=pm.pod_id
         where pm.user_id=p.id and pm.left_at is null and po.archived_at is null), '[]'::jsonb) as pods
     from profiles p where p.onboarded_at is not null and p.is_demo=$1
       and ($2='' or p.display_name ilike '%' || $2 || '%')
       and (not $3::boolean or (not exists(select 1 from pod_memberships pm where pm.user_id=p.id and pm.left_at is null)
         and not exists(select 1 from mentor_assignments ma where ma.mentor_id=p.id and ma.ended_at is null)
         and not exists(select 1 from organization_role_assignments r where r.user_id=p.id and r.revoked_at is null and r.role in ('operations_admin','ceo','support_agent'))))
     order by p.display_name limit 150`, [a.isDemo,term.trim().slice(0,60).replace(/[%_\\]/g,''),unassigned]);
}
