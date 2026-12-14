import { z } from 'zod';
import type { Queryable } from '../db/client';
import { assertCan,assertCanManagePod, can, deptRole, type Actor, type DeptSlug, type OrgRole } from '../authz';
import { conflict, forbidden, invalid, notFound } from '../errors';
import { audit, notify } from '../platform';
import { parse, text } from '../validation';

export const TASK_STATUS: Record<string, string> = { todo: 'К выполнению', in_progress: 'В работе', blocked: 'Есть проблема', done: 'Готово' };

/** Departments the actor may manage tasks in. */
function manageableDepts(a: Actor): DeptSlug[] {
  return a.departments.filter((d) => d.role === 'head').map((d) => d.slug);
}

export async function departmentsOverview(q: Queryable, a: Actor) {
  const all = can(a, 'org.overview');
  const mine = a.departments.map((d) => d.slug);
  if (!all && !mine.length) throw forbidden();
  return q.query(
    `select d.*, (select count(*)::int from department_memberships m where m.department_id=d.id and m.ended_at is null) as members,
            (select pr.display_name from department_memberships m join profiles pr on pr.id=m.user_id
              where m.department_id=d.id and m.ended_at is null and m.role='head') as head,
            (select count(*)::int from department_tasks t where t.department_id=d.id and t.status <> 'done') as open_tasks,
            (select count(*)::int from department_tasks t where t.department_id=d.id and t.status <> 'done' and t.due_date < (now() + interval '5 hours')::date) as overdue_tasks
       from departments d where $1 or d.slug = any($2::text[]) order by d.name`,
    [all, mine]);
}

export async function departmentDetail(q: Queryable, a: Actor, slug: DeptSlug) {
  if (!can(a, 'org.overview') && !deptRole(a, slug)) throw forbidden();
  const [d] = await q.query(`select * from departments where slug=$1`, [slug]);
  if (!d) throw notFound();
  const members = await q.query(
    `select m.id, m.role, m.title, m.started_at, p.id as user_id, p.display_name from department_memberships m
       join profiles p on p.id=m.user_id where m.department_id=$1 and m.ended_at is null order by m.role, p.display_name`, [d.id]);
  const tasks = await q.query(
    `select t.*, p.display_name as assignee from department_tasks t left join profiles p on p.id=t.assignee_id
      where t.department_id=$1 order by (t.status='done'), t.due_date nulls last limit 100`, [d.id]);
  return { department: d, members, tasks, canManage: deptRole(a, slug) === 'head' || can(a, 'org.tasks.cross_department') };
}

const taskSchema = z.object({
  departmentSlug: z.string().optional().or(z.literal('')),
  title: text(1, 160, 'Название'),
  description: z.string().trim().max(4000).default(''),
  assigneeId: z.string().uuid().optional().or(z.literal('')),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
});

export async function createTask(q: Queryable, a: Actor, input: z.input<typeof taskSchema>) {
  const d = parse(taskSchema, input);
  if (d.departmentSlug) {
    if (!manageableDepts(a).includes(d.departmentSlug as DeptSlug) && !can(a, 'org.tasks.cross_department')) throw forbidden();
  } else {
    assertCan(a, 'org.tasks.cross_department');
  }
  const [dept] = d.departmentSlug ? await q.query(`select id from departments where slug=$1`, [d.departmentSlug]) : [null];
  const [t] = await q.query(
    `insert into department_tasks (department_id, title, description, assignee_id, due_date, created_by) values ($1,$2,$3,$4,$5,$6) returning id`,
    [dept?.id ?? null, d.title, d.description, d.assigneeId || null, d.dueDate || null, a.id]);
  if (d.assigneeId) await notify(q, [d.assigneeId], { kind: 'task_assigned', title: `Новая задача: ${d.title}`, link: `/app/org/tasks/${t.id}` });
  return t.id as string;
}

export async function getTask(q: Queryable, a: Actor, id: string) {
  const [t] = await q.query(
    `select t.*, d.slug as dept_slug, d.name as dept_name, p.display_name as assignee, c.display_name as creator
       from department_tasks t left join departments d on d.id=t.department_id
       left join profiles p on p.id=t.assignee_id left join profiles c on c.id=t.created_by where t.id=$1`, [id]);
  if (!t) throw notFound('Задача не найдена');
  const allowed = t.assignee_id === a.id || t.created_by === a.id || can(a, 'org.overview')
    || (t.dept_slug && deptRole(a, t.dept_slug));
  if (!allowed) throw forbidden();
  const comments = await q.query(
    `select c.*, p.display_name from task_comments c join profiles p on p.id=c.author_id where c.task_id=$1 order by c.created_at`, [id]);
  return { task: t, comments, canEdit: t.assignee_id === a.id || t.created_by === a.id || can(a, 'org.tasks.cross_department') || (t.dept_slug && deptRole(a, t.dept_slug) === 'head') };
}

export async function updateTaskStatus(q: Queryable, a: Actor, id: string, status: string) {
  const { canEdit } = await getTask(q, a, id);
  if (!canEdit) throw forbidden();
  if (!TASK_STATUS[status]) throw invalid('Неизвестный статус');
  await q.query(`update department_tasks set status=$2, updated_at=now() where id=$1`, [id, status]);
}

export async function commentTask(q: Queryable, a: Actor, id: string, body: string) {
  await getTask(q, a, id);
  await q.query(`insert into task_comments (task_id, author_id, body) values ($1,$2,$3)`, [id, a.id, parse(text(1, 2000, 'Комментарий'), body)]);
}

export async function myTasks(q: Queryable, a: Actor) {
  return q.query(
    `select t.*, d.name as dept_name from department_tasks t left join departments d on d.id=t.department_id
      where t.assignee_id=$1 and t.status <> 'done' order by t.due_date nulls last limit 50`, [a.id]);
}

export async function crossTasks(q: Queryable, a: Actor) {
  assertCan(a, 'org.overview');
  return q.query(
    `select t.*, d.name as dept_name, p.display_name as assignee from department_tasks t left join departments d on d.id=t.department_id
       left join profiles p on p.id=t.assignee_id where t.status <> 'done' order by t.due_date nulls last limit 100`);
}

/** Aggregates only. No submissions, chats or confidential feedback leak into leadership views. */
export async function orgMetrics(q: Queryable, a: Actor) {
  assertCan(a, 'org.overview');
  const [m] = await q.query(
    `select (select count(*)::int from profiles where onboarded_at is not null) as people,
            (select count(*)::int from pods where archived_at is null) as pods,
            (select count(distinct user_id)::int from attempts where answered_at > now() - interval '7 days') as active_practice_7d,
            (select count(*)::int from submissions where submitted_at > now() - interval '7 days') as submissions_7d,
            (select count(*)::int from events where kind='pod_meeting' and status='scheduled' and starts_at between now() - interval '7 days' and now()) as meetings_7d,
            (select count(*)::int from duel_matches where finished_at > now() - interval '7 days') as duels_7d,
            (select count(*)::int from support_tickets where status <> 'resolved') as open_tickets`);
  return m;
}

// ───────────── Role management ─────────────
export async function assignOrgRole(q: Queryable, a: Actor, userId: string, role: OrgRole, note: string) {
  if (role === 'technical_admin') {
    // a privileged technical permission is NOT the same as a public title
    if (!can(a, 'org.roles.assign_technical')) throw forbidden('Техническое разрешение выдаёт только Technical admin');
  } else if (role === 'ceo') {
    throw forbidden('Роль CEO назначается только через серверную конфигурацию');
  } else {
    assertCan(a, 'org.roles.assign');
  }
  const [dup] = await q.query(`select 1 from organization_role_assignments where user_id=$1 and role=$2 and revoked_at is null`, [userId, role]);
  if (dup) throw conflict('Роль уже назначена');
  await q.query(`insert into organization_role_assignments (user_id, role, granted_by, note) values ($1,$2,$3,$4)`, [userId, role, a.id, note || null]);
  await audit(q, a.id, 'role.grant', { type: 'profile', id: userId }, { role, note });
}

export async function revokeOrgRole(q: Queryable, a: Actor, assignmentId: string) {
  const [r] = await q.query(`select * from organization_role_assignments where id=$1 and revoked_at is null`, [assignmentId]);
  if (!r) throw notFound();
  if (r.role === 'technical_admin' ? !can(a, 'org.roles.assign_technical') : !can(a, 'org.roles.assign')) throw forbidden();
  if (r.user_id === a.id) throw invalid('Нельзя снять роль с самого себя');
  await q.query(`update organization_role_assignments set revoked_at=now(), revoked_by=$2 where id=$1`, [assignmentId, a.id]);
  await audit(q, a.id, 'role.revoke', { type: 'profile', id: r.user_id }, { role: r.role });
}

export async function setDepartmentMember(q: Queryable, a: Actor, slug: DeptSlug, userId: string, role: 'head' | 'staff', title: string) {
  const isHeadHere = deptRole(a, slug) === 'head';
  if (!(can(a, 'org.roles.assign') || (isHeadHere && role === 'staff'))) throw forbidden();
  const [d] = await q.query(`select id from departments where slug=$1`, [slug]);
  if (!d) throw notFound();
  await q.query(`update department_memberships set ended_at=now() where department_id=$1 and user_id=$2 and ended_at is null`, [d.id, userId]);
  if (role === 'head') {
    await q.query(`update department_memberships set role='staff' where department_id=$1 and role='head' and ended_at is null`, [d.id]);
  }
  await q.query(`insert into department_memberships (department_id, user_id, role, title, granted_by) values ($1,$2,$3,$4,$5)`, [d.id, userId, role, title || null, a.id]);
  await audit(q, a.id, 'department.member.set', { type: 'department', id: slug }, { userId, role });
}

export async function removeDepartmentMember(q: Queryable, a: Actor, membershipId: string) {
  const [m] = await q.query(`select m.*, d.slug from department_memberships m join departments d on d.id=m.department_id where m.id=$1 and m.ended_at is null`, [membershipId]);
  if (!m) throw notFound();
  if (!(can(a, 'org.roles.assign') || (deptRole(a, m.slug) === 'head' && m.role === 'staff'))) throw forbidden();
  await q.query(`update department_memberships set ended_at=now() where id=$1`, [membershipId]);
  await audit(q, a.id, 'department.member.remove', { type: 'department', id: m.slug }, { userId: m.user_id });
}

export async function roleAssignments(q: Queryable) {
  return q.query(
    `select r.id, r.role, r.granted_at, r.note, p.id as user_id, p.display_name, g.display_name as granted_by_name
       from organization_role_assignments r join profiles p on p.id=r.user_id left join profiles g on g.id=r.granted_by
      where r.revoked_at is null order by r.role, p.display_name`);
}

// ───────────── Announcements (Media / Operations) ─────────────
const annSchema = z.object({
  title: text(1, 160, 'Заголовок'),
  body: text(1, 4000, 'Текст'),
  audience: z.enum(['all', 'exam', 'pod']),
  exam: z.enum(['SAT', 'IELTS', 'AP', 'NUET']).optional(),
  podId: z.string().uuid().optional().or(z.literal('')),
});

export async function publishAnnouncement(q: Queryable, a: Actor, input: z.input<typeof annSchema>) {
  const d = parse(annSchema, input);
  if(d.audience==='pod'&&d.podId&&!can(a,'content.announcements.publish'))assertCanManagePod(a,d.podId);
  else assertCan(a, 'content.announcements.publish');
  if (d.audience === 'exam' && !d.exam) throw invalid('Выберите экзамен');
  if (d.audience === 'pod' && !d.podId) throw invalid('Выберите Pod');
  const [ann] = await q.query(
    `insert into announcements (title, body, audience, exam, pod_id, author_id) values ($1,$2,$3,$4,$5,$6) returning id`,
    [d.title, d.body, d.audience, d.audience === 'exam' ? d.exam : null, d.audience === 'pod' ? d.podId : null, a.id]);
  await audit(q, a.id, 'announcement.publish', { type: 'announcement', id: ann.id }, { audience: d.audience });
  const recipients=await q.query<{id:string}>(`select p.id from profiles p where p.onboarded_at is not null and p.is_demo=$1 and
      ($2='all' or ($2='exam' and $3=any(p.exam_tracks)) or ($2='pod' and exists(select 1 from pod_memberships m where m.user_id=p.id and m.pod_id=$4 and m.left_at is null)))`,[a.isDemo,d.audience,d.exam??null,d.podId||null]);
  await notify(q,recipients.map(r=>r.id),{kind:'announcement',title:d.title,body:d.body,link:'/app',dedupeKey:'announcement:'+ann.id});
  return ann.id as string;
}

export async function announcementsFor(q: Queryable, a: Actor, limit = 5) {
  const podIds = [...new Set([...a.memberPodIds, ...a.mentorPodIds])];
  return q.query(
    `select an.*, p.display_name as author from announcements an left join profiles p on p.id=an.author_id
      where an.audience='all' or (an.audience='exam' and an.exam = any($1::text[])) or (an.audience='pod' and an.pod_id = any($2::uuid[]))
      order by an.published_at desc limit $3`,
    [a.examTracks, podIds, limit]);
}

export async function eventRegistrations(q: Queryable, a: Actor, eventId: string) {
  assertCan(a, 'events.general.manage');
  return q.query(
    `select r.status, r.updated_at, p.display_name from event_registrations r join profiles p on p.id=r.user_id
      where r.event_id=$1 order by r.status, p.display_name`, [eventId]);
}
