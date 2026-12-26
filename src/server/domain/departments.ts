import 'server-only';
import { z } from 'zod';
import { withRls, type Queryable } from '../db/client';
import {
  canManageDept, canManageDeptTasks, canViewDept, canContributeDept, assertDept, hasRole, isPlatformAdmin, deptRole,
  type Actor, type DeptRole,
} from '../authz';
import { conflict, forbidden, invalid, isUniqueViolation, notFound } from '../errors';
import { audit, cancelJobs, eventAudience, notify, scheduleMeetingReminders } from '../platform';
import { parse, safeHttpUrl, text } from '../validation';
import { formatDateTime, parseKzLocal } from '@/lib/time';

/*
 * Department workspaces. Reads are authorised here (canViewDept) and use the owner connection,
 * so the page can show names and dates. Every write runs inside withRls(): the same statement is
 * re-checked by Postgres row-level security as the signed-in person (qauym_user), so a missed
 * check in the server code still cannot touch another department.
 */

export const TASK_STATUS = { todo: 'К выполнению', in_progress: 'В работе', review: 'На проверке', blocked: 'Есть проблема', done: 'Готово' } as const;
export type TaskStatus = keyof typeof TASK_STATUS;
export const TASK_PRIORITY = { low: 'Низкий', normal: 'Обычный', high: 'Высокий', urgent: 'Срочно' } as const;
export const PROJECT_STATUS = { planned: 'Запланирован', active: 'В работе', on_hold: 'На паузе', done: 'Завершён', cancelled: 'Отменён' } as const;

export interface Department {
  id: string; slug: string; name: string; description: string; sort_order: number;
}

export async function getDepartment(q: Queryable, slug: string): Promise<Department> {
  const [d] = await q.query<Department>(
    `select id, slug, name, coalesce(description, '') as description, sort_order from departments where slug = $1 and archived_at is null`, [slug]);
  if (!d) throw notFound('Департамент не найден');
  return d;
}

async function assertView(q: Queryable, a: Actor, slug: string) {
  const d = await getDepartment(q, slug);
  assertDept(canViewDept(a, slug));
  return d;
}

/** One statement under RLS; zero affected rows means the database refused it. */
async function rlsOne<T extends Record<string, unknown>>(q: Queryable, a: Actor, sql: string, params: unknown[]): Promise<T> {
  const rows = await withRls(q, a.id, () => q.query<T>(sql, params));
  if (!rows[0]) throw forbidden('Нет прав для этого департамента');
  return rows[0];
}

// ───────────── Directory and overview ─────────────

/** Every active department with its Head and live counters (counters only where the person may look inside). */
export async function listDepartments(q: Queryable, a: Actor) {
  const rows = await q.query(
    `select d.id, d.slug, d.name, coalesce(d.description, '') as description,
            h.display_name as head_name, h.avatar_url as head_avatar, h.id as head_id,
            (select count(*)::int from department_memberships m where m.department_id = d.id and m.ended_at is null) as members,
            (select count(*)::int from department_tasks t where t.department_id = d.id and t.status <> 'done') as open_tasks,
            (select count(*)::int from department_tasks t where t.department_id = d.id and t.status <> 'done'
               and t.due_date < (now() + interval '5 hours')::date) as overdue_tasks,
            (select count(*)::int from department_projects p where p.department_id = d.id and p.status = 'active') as active_projects
       from departments d
       left join department_memberships hm on hm.department_id = d.id and hm.ended_at is null and hm.role = 'head'
       left join profiles h on h.id = hm.user_id
      where d.archived_at is null
      order by d.sort_order, d.name`);
  return rows.map((r) => {
    const visible = canViewDept(a, r.slug);
    return {
      id: r.id as string,
      slug: r.slug as string,
      name: r.name as string,
      description: r.description as string,
      head_name: r.head_name as string | null,
      head_avatar: r.head_avatar as string | null,
      members: r.members as number,
      visible,
      myRole: deptRole(a, r.slug),
      open_tasks: visible ? (r.open_tasks as number) : null,
      overdue_tasks: visible ? (r.overdue_tasks as number) : null,
      active_projects: visible ? (r.active_projects as number) : null,
    };
  });
}

export async function departmentOverview(q: Queryable, a: Actor, slug: string) {
  const d = await assertView(q, a, slug);
  const [stats] = await q.query(
    `select (select count(*)::int from department_memberships where department_id = $1 and ended_at is null) as members,
            (select count(*)::int from department_tasks where department_id = $1 and status <> 'done') as open_tasks,
            (select count(*)::int from department_tasks where department_id = $1 and status <> 'done'
               and due_date < (now() + interval '5 hours')::date) as overdue_tasks,
            (select count(*)::int from department_tasks where department_id = $1 and status = 'done'
               and completed_at > now() - interval '30 days') as done_30d,
            (select count(*)::int from department_projects where department_id = $1 and status = 'active') as active_projects,
            (select count(*)::int from events where department_id = $1 and status = 'scheduled' and starts_at > now()) as upcoming_events`,
    [d.id]);
  const [head] = await q.query(
    `select p.id, p.display_name, p.avatar_url, p.headline from department_memberships m join profiles p on p.id = m.user_id
      where m.department_id = $1 and m.ended_at is null and m.role = 'head'`, [d.id]);
  const [myOpen] = await q.query(
    `select count(*)::int as n from department_tasks where department_id = $1 and assignee_id = $2 and status <> 'done'`, [d.id, a.id]);
  return {
    department: d,
    head: (head ?? null) as { id: string; display_name: string; avatar_url: string | null; headline: string | null } | null,
    stats: stats as { members: number; open_tasks: number; overdue_tasks: number; done_30d: number; active_projects: number; upcoming_events: number },
    myOpenTasks: myOpen.n as number,
    myRole: deptRole(a, slug),
    canManage: canManageDept(a, slug),
    canManageTasks: canManageDeptTasks(a, slug),
    canContribute: canContributeDept(a, slug),
    canAppointHead: isPlatformAdmin(a) || hasRole(a, 'ceo'),
  };
}

export async function departmentTeam(q: Queryable, a: Actor, slug: string) {
  const d = await assertView(q, a, slug);
  return q.query(
    `select m.id, m.role, m.title, m.started_at, p.id as user_id, p.display_name, p.avatar_url, p.headline,
            (select count(*)::int from department_tasks t where t.department_id = m.department_id and t.assignee_id = p.id and t.status <> 'done') as open_tasks
       from department_memberships m join profiles p on p.id = m.user_id
      where m.department_id = $1 and m.ended_at is null
      order by (m.role = 'head') desc, p.display_name`, [d.id]);
}

/** People who can be added to a team: onboarded, real, not already in it. */
export async function memberCandidates(q: Queryable, a: Actor, slug: string) {
  const d = await getDepartment(q, slug);
  assertDept(canManageDept(a, slug));
  return q.query<{ id: string; display_name: string; headline: string | null }>(
    `select p.id, p.display_name, p.headline from profiles p
      where p.onboarded_at is not null and not p.is_demo
        and not exists (select 1 from department_memberships m where m.department_id = $1 and m.user_id = p.id and m.ended_at is null)
      order by p.display_name limit 500`, [d.id]);
}

export async function departmentTasks(q: Queryable, a: Actor, slug: string, filter: { status?: string; mine?: boolean } = {}) {
  const d = await assertView(q, a, slug);
  const status = filter.status && filter.status in TASK_STATUS ? filter.status : null;
  return q.query(
    `select t.id, t.title, t.status, t.priority, t.due_date, t.updated_at, t.project_id, pr.title as project_title,
            p.id as assignee_id, p.display_name as assignee, p.avatar_url as assignee_avatar
       from department_tasks t left join profiles p on p.id = t.assignee_id
       left join department_projects pr on pr.id = t.project_id
      where t.department_id = $1 and ($2::text is null or t.status = $2) and (not $3 or t.assignee_id = $4)
      order by (t.status = 'done'), case t.priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end,
               t.due_date nulls last, t.created_at desc
      limit 300`, [d.id, status, Boolean(filter.mine), a.id]);
}

export async function departmentProjects(q: Queryable, a: Actor, slug: string) {
  const d = await assertView(q, a, slug);
  return q.query(
    `select pr.*, l.display_name as lead_name, l.avatar_url as lead_avatar,
            (select count(*)::int from department_tasks t where t.project_id = pr.id) as tasks_total,
            (select count(*)::int from department_tasks t where t.project_id = pr.id and t.status = 'done') as tasks_done
       from department_projects pr left join profiles l on l.id = pr.lead_id
      where pr.department_id = $1
      order by case pr.status when 'active' then 0 when 'planned' then 1 when 'on_hold' then 2 else 3 end, pr.due_on nulls last`, [d.id]);
}

export async function departmentEvents(q: Queryable, a: Actor, slug: string) {
  const d = await assertView(q, a, slug);
  return q.query(
    `select e.id, e.title, e.description, e.starts_at, e.ends_at, e.status, e.audience, e.location, e.meeting_format, e.meeting_url,
            o.display_name as organizer,
            (select count(*)::int from event_registrations r where r.event_id = e.id and r.status = 'going') as going
       from events e left join profiles o on o.id = e.organizer_id
      where e.department_id = $1
      order by (e.starts_at < now()), case when e.starts_at >= now() then e.starts_at end asc, e.starts_at desc
      limit 100`, [d.id]);
}

export async function departmentAnnouncements(q: Queryable, a: Actor, slug: string) {
  const d = await assertView(q, a, slug);
  return q.query(
    `select an.id, an.title, an.body, an.pinned, an.published_at, p.display_name as author, p.avatar_url as author_avatar
       from announcements an left join profiles p on p.id = an.author_id
      where an.department_id = $1 and an.audience = 'department'
      order by an.pinned desc, an.published_at desc limit 100`, [d.id]);
}

export async function departmentResources(q: Queryable, a: Actor, slug: string) {
  const d = await assertView(q, a, slug);
  return q.query(
    `select r.id, r.title, r.url, r.description, r.kind, r.created_at, r.created_by, p.display_name as author
       from resources r left join profiles p on p.id = r.created_by
      where r.department_id = $1 order by r.created_at desc limit 200`, [d.id]);
}

/** Change history from the audit log: team, roles, tasks, projects, publications. */
export async function departmentHistory(q: Queryable, a: Actor, slug: string) {
  await assertView(q, a, slug);
  return q.query(
    `select l.id, l.action, l.metadata, l.created_at, p.display_name as actor, p.avatar_url as actor_avatar
       from audit_logs l left join profiles p on p.id = l.actor_id
      where l.target_type = 'department' and l.target_id = $1
      order by l.created_at desc limit 100`, [slug]);
}

const deptAudit = (q: Queryable, a: Actor, slug: string, action: string, meta: Record<string, unknown>) =>
  audit(q, a.id, action, { type: 'department', id: slug }, meta);

// ───────────── Team ─────────────

const memberSchema = z.object({
  userId: z.string().uuid('Выберите человека'),
  role: z.enum(['head', 'staff']),
  title: z.string().trim().max(120, 'Должность: до 120 символов'),
});

export async function addDepartmentMember(q: Queryable, a: Actor, slug: string, input: z.input<typeof memberSchema>) {
  const d = await getDepartment(q, slug);
  const m = parse(memberSchema, input);
  assertDept(canManageDept(a, slug));
  if (m.role === 'head' && !(isPlatformAdmin(a) || hasRole(a, 'ceo'))) throw forbidden('Head назначают CEO или Platform Administrator');
  const [person] = await q.query(`select display_name from profiles where id = $1 and not is_demo and onboarded_at is not null`, [m.userId]);
  if (!person) throw notFound('Человек не найден');
  try {
    await withRls(q, a.id, async () => {
      // An existing membership of this person in this department is closed first (role change).
      await q.query(`update department_memberships set ended_at = now() where department_id = $1 and user_id = $2 and ended_at is null`, [d.id, m.userId]);
      if (m.role === 'head') {
        await q.query(`update department_memberships set role = 'staff' where department_id = $1 and role = 'head' and ended_at is null`, [d.id]);
      }
      const rows = await q.query(
        `insert into department_memberships (department_id, user_id, role, title, granted_by) values ($1, $2, $3, nullif($4, ''), $5) returning id`,
        [d.id, m.userId, m.role, m.title, a.id]);
      if (!rows[0]) throw forbidden();
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict('Этот человек уже в команде');
    throw e;
  }
  await deptAudit(q, a, slug, 'department.member.set', { userId: m.userId, name: person.display_name, role: m.role, title: m.title || null });
  await notify(q, [m.userId], {
    kind: 'department', title: m.role === 'head' ? `Вы назначены Head: ${d.name}` : `Вас добавили в команду: ${d.name}`,
    link: `/app/departments/${slug}`,
  });
}

export async function removeDepartmentMember(q: Queryable, a: Actor, slug: string, membershipId: string) {
  const d = await getDepartment(q, slug);
  assertDept(canManageDept(a, slug));
  const [m] = await q.query(
    `select m.id, m.user_id, m.role, p.display_name from department_memberships m join profiles p on p.id = m.user_id
      where m.id = $1 and m.department_id = $2 and m.ended_at is null`, [membershipId, d.id]);
  if (!m) throw notFound('Сотрудник не найден');
  if (m.role === 'head' && !(isPlatformAdmin(a) || hasRole(a, 'ceo'))) throw forbidden('Снять Head могут CEO или Platform Administrator');
  if (m.user_id === a.id && m.role === 'head') throw invalid('Нельзя снять с себя роль Head');
  await rlsOne(q, a, `update department_memberships set ended_at = now() where id = $1 returning id`, [membershipId]);
  await deptAudit(q, a, slug, 'department.member.remove', { userId: m.user_id, name: m.display_name, role: m.role as DeptRole });
}

// ───────────── Tasks ─────────────

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Некорректная дата').optional().or(z.literal(''));

const taskSchema = z.object({
  title: text(2, 160, 'Название'),
  description: z.string().trim().max(4000, 'Описание: до 4000 символов').default(''),
  assigneeId: z.string().uuid().optional().or(z.literal('')),
  projectId: z.string().uuid().optional().or(z.literal('')),
  dueDate: dateStr,
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
});

async function assertAssignee(q: Queryable, deptId: string, userId: string) {
  const [ok] = await q.query(`select 1 from department_memberships where department_id = $1 and user_id = $2 and ended_at is null`, [deptId, userId]);
  if (!ok) throw invalid('Исполнитель должен быть в команде департамента');
}

export async function createDepartmentTask(q: Queryable, a: Actor, slug: string, input: z.input<typeof taskSchema>) {
  const d = await getDepartment(q, slug);
  const t = parse(taskSchema, input);
  assertDept(canManageDeptTasks(a, slug));
  if (t.assigneeId) await assertAssignee(q, d.id, t.assigneeId);
  if (t.projectId) {
    const [p] = await q.query(`select 1 from department_projects where id = $1 and department_id = $2`, [t.projectId, d.id]);
    if (!p) throw invalid('Проект не найден в этом департаменте');
  }
  const row = await rlsOne<{ id: string }>(q, a,
    `insert into department_tasks (department_id, title, description, assignee_id, project_id, due_date, priority, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [d.id, t.title, t.description, t.assigneeId || null, t.projectId || null, t.dueDate || null, t.priority, a.id]);
  await deptAudit(q, a, slug, 'task.create', { taskId: row.id, title: t.title });
  if (t.assigneeId && t.assigneeId !== a.id) {
    await notify(q, [t.assigneeId], { kind: 'task_assigned', title: `Новая задача: ${t.title}`, link: `/app/tasks/${row.id}` });
  }
  return row.id;
}

/** Leadership who run work across departments (the same roles row-level security allows) keep their own tasks outside any department. */
export const canCreatePersonalTask = (a: Actor) => hasRole(a, 'chief_of_staff') || hasRole(a, 'ceo') || isPlatformAdmin(a);

const personalTaskSchema = taskSchema.omit({ assigneeId: true, projectId: true });

/** A task for yourself: no department, assigned to you, visible in "Мои задачи". */
export async function createPersonalTask(q: Queryable, a: Actor, input: z.input<typeof personalTaskSchema>) {
  if (!canCreatePersonalTask(a)) throw forbidden('Личные задачи создают руководители организации');
  const t = parse(personalTaskSchema, input);
  const row = await rlsOne<{ id: string }>(q, a,
    `insert into department_tasks (department_id, title, description, assignee_id, due_date, priority, created_by)
     values (null, $1, $2, $3, $4, $5, $3) returning id`,
    [t.title, t.description, a.id, t.dueDate || null, t.priority]);
  await audit(q, a.id, 'task.create', { type: 'task', id: row.id }, { title: t.title, personal: true });
  return row.id;
}

export async function getTask(q: Queryable, a: Actor, id: string) {
  const [t] = await q.query(
    `select t.*, d.slug as dept_slug, d.name as dept_name, p.display_name as assignee, p.avatar_url as assignee_avatar,
            c.display_name as creator, pr.title as project_title
       from department_tasks t left join departments d on d.id = t.department_id
       left join profiles p on p.id = t.assignee_id left join profiles c on c.id = t.created_by
       left join department_projects pr on pr.id = t.project_id
      where t.id = $1`, [id]);
  if (!t) throw notFound('Задача не найдена');
  const leadership = isPlatformAdmin(a) || hasRole(a, 'ceo') || hasRole(a, 'chief_of_staff');
  const viewable = t.assignee_id === a.id || t.created_by === a.id || (t.dept_slug ? canViewDept(a, t.dept_slug) : leadership);
  if (!viewable) throw forbidden('Нет доступа к этой задаче');
  const comments = await q.query(
    `select c.id, c.body, c.created_at, p.display_name, p.avatar_url from task_comments c join profiles p on p.id = c.author_id
      where c.task_id = $1 order by c.created_at`, [id]);
  const manage = t.dept_slug ? canManageDeptTasks(a, t.dept_slug) : leadership;
  const members = manage && t.department_id
    ? await q.query<{ id: string; display_name: string }>(
      `select p.id, p.display_name from department_memberships m join profiles p on p.id = m.user_id
        where m.department_id = $1 and m.ended_at is null order by p.display_name`, [t.department_id])
    // a task outside departments keeps its current assignee when edited
    : manage && t.assignee_id ? [{ id: t.assignee_id as string, display_name: t.assignee as string }] : [];
  return { task: t, comments, canManage: manage, canUpdateStatus: manage || t.assignee_id === a.id, members };
}

export async function updateTaskStatus(q: Queryable, a: Actor, id: string, status: string) {
  if (!(status in TASK_STATUS)) throw invalid('Неизвестный статус');
  const { task, canUpdateStatus } = await getTask(q, a, id);
  if (!canUpdateStatus) throw forbidden('Статус меняют исполнитель и руководители департамента');
  await rlsOne(q, a,
    `update department_tasks set status = $2, updated_at = now(),
       completed_at = case when $2 = 'done' then coalesce(completed_at, now()) else null end
     where id = $1 returning id`, [id, status]);
  if (task.dept_slug) await deptAudit(q, a, task.dept_slug, 'task.status', { taskId: id, title: task.title, from: task.status, to: status });
  if (task.created_by && task.created_by !== a.id && status === 'done') {
    await notify(q, [task.created_by], { kind: 'task_done', title: `Задача выполнена: ${task.title}`, link: `/app/tasks/${id}` });
  }
  return task.dept_slug as string | null;
}

export async function updateTask(q: Queryable, a: Actor, id: string, input: z.input<typeof taskSchema>) {
  const { task, canManage } = await getTask(q, a, id);
  if (!canManage) throw forbidden('Редактировать задачу могут руководители департамента');
  const t = parse(taskSchema, input);
  if (t.assigneeId && task.department_id) await assertAssignee(q, task.department_id, t.assigneeId);
  await rlsOne(q, a,
    `update department_tasks set title = $2, description = $3, assignee_id = $4, due_date = $5, priority = $6, updated_at = now()
     where id = $1 returning id`, [id, t.title, t.description, t.assigneeId || null, t.dueDate || null, t.priority]);
  if (task.dept_slug) await deptAudit(q, a, task.dept_slug, 'task.update', { taskId: id, title: t.title });
  if (t.assigneeId && t.assigneeId !== task.assignee_id && t.assigneeId !== a.id) {
    await notify(q, [t.assigneeId], { kind: 'task_assigned', title: `Вам назначена задача: ${t.title}`, link: `/app/tasks/${id}` });
  }
}

export async function deleteTask(q: Queryable, a: Actor, id: string) {
  const { task, canManage } = await getTask(q, a, id);
  if (!canManage) throw forbidden('Удалять задачи могут руководители департамента');
  await rlsOne(q, a, `delete from department_tasks where id = $1 returning id`, [id]);
  if (task.dept_slug) await deptAudit(q, a, task.dept_slug, 'task.delete', { taskId: id, title: task.title });
  return task.dept_slug as string | null;
}

export async function commentTask(q: Queryable, a: Actor, id: string, body: string) {
  const { task } = await getTask(q, a, id);
  const value = parse(text(1, 2000, 'Комментарий'), body);
  await rlsOne(q, a, `insert into task_comments (task_id, author_id, body) values ($1, $2, $3) returning id`, [id, a.id, value]);
  const others = [task.assignee_id, task.created_by].filter((u): u is string => Boolean(u) && u !== a.id);
  if (others.length) await notify(q, others, { kind: 'task_comment', title: `Комментарий к задаче: ${task.title}`, link: `/app/tasks/${id}` });
}

/** Tasks assigned to me across departments, for the personal dashboard. */
export async function myTasks(q: Queryable, a: Actor, limit = 20) {
  return q.query(
    `select t.id, t.title, t.status, t.priority, t.due_date, t.created_by, d.name as dept_name, d.slug as dept_slug
       from department_tasks t left join departments d on d.id = t.department_id
      where t.assignee_id = $1 and t.status <> 'done'
      order by t.due_date nulls last, t.created_at desc limit $2`, [a.id, limit]);
}

// ───────────── Projects ─────────────

const projectSchema = z.object({
  title: text(2, 160, 'Название'),
  description: z.string().trim().max(4000, 'Описание: до 4000 символов').default(''),
  leadId: z.string().uuid().optional().or(z.literal('')),
  startsOn: dateStr,
  dueOn: dateStr,
  status: z.enum(['planned', 'active', 'on_hold', 'done', 'cancelled']).default('planned'),
});

export async function createProject(q: Queryable, a: Actor, slug: string, input: z.input<typeof projectSchema>) {
  const d = await getDepartment(q, slug);
  const p = parse(projectSchema, input);
  assertDept(canManageDeptTasks(a, slug));
  if (p.startsOn && p.dueOn && p.dueOn < p.startsOn) throw invalid('Срок не может быть раньше начала');
  if (p.leadId) await assertAssignee(q, d.id, p.leadId);
  const row = await rlsOne<{ id: string }>(q, a,
    `insert into department_projects (department_id, title, description, status, lead_id, starts_on, due_on, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [d.id, p.title, p.description, p.status, p.leadId || null, p.startsOn || null, p.dueOn || null, a.id]);
  await deptAudit(q, a, slug, 'project.create', { projectId: row.id, title: p.title });
  return row.id;
}

export async function setProjectStatus(q: Queryable, a: Actor, slug: string, projectId: string, status: string) {
  if (!(status in PROJECT_STATUS)) throw invalid('Неизвестный статус');
  const d = await getDepartment(q, slug);
  assertDept(canManageDeptTasks(a, slug));
  const row = await rlsOne<{ title: string }>(q, a,
    `update department_projects set status = $3, updated_at = now() where id = $1 and department_id = $2 returning title`, [projectId, d.id, status]);
  await deptAudit(q, a, slug, 'project.status', { projectId, title: row.title, to: status });
}

export async function deleteProject(q: Queryable, a: Actor, slug: string, projectId: string) {
  const d = await getDepartment(q, slug);
  assertDept(canManageDeptTasks(a, slug));
  const row = await rlsOne<{ title: string }>(q, a,
    `delete from department_projects where id = $1 and department_id = $2 returning title`, [projectId, d.id]);
  await deptAudit(q, a, slug, 'project.delete', { projectId, title: row.title });
}

// ───────────── Announcements ─────────────

const announcementSchema = z.object({
  title: text(2, 160, 'Заголовок'),
  body: text(2, 4000, 'Текст'),
  pinned: z.boolean().default(false),
});

export async function publishDepartmentAnnouncement(q: Queryable, a: Actor, slug: string, input: z.input<typeof announcementSchema>) {
  const d = await getDepartment(q, slug);
  const n = parse(announcementSchema, input);
  assertDept(canManageDept(a, slug));
  const row = await rlsOne<{ id: string }>(q, a,
    `insert into announcements (title, body, audience, department_id, pinned, author_id) values ($1, $2, 'department', $3, $4, $5) returning id`,
    [n.title, n.body, d.id, n.pinned, a.id]);
  await deptAudit(q, a, slug, 'announcement.publish', { announcementId: row.id, title: n.title });
  const team = await q.query<{ user_id: string }>(
    `select user_id from department_memberships where department_id = $1 and ended_at is null and user_id <> $2`, [d.id, a.id]);
  await notify(q, team.map((t) => t.user_id), {
    kind: 'announcement', title: n.title, body: n.body.slice(0, 200), link: `/app/departments/${slug}/announcements`, dedupeKey: `announcement:${row.id}`,
  });
}

export async function deleteDepartmentAnnouncement(q: Queryable, a: Actor, slug: string, id: string) {
  const d = await getDepartment(q, slug);
  assertDept(canManageDept(a, slug));
  const row = await rlsOne<{ title: string }>(q, a,
    `delete from announcements where id = $1 and department_id = $2 and audience = 'department' returning title`, [id, d.id]);
  await deptAudit(q, a, slug, 'announcement.delete', { announcementId: id, title: row.title });
}

// ───────────── Resources ─────────────

const resourceSchema = z.object({
  title: text(2, 160, 'Название'),
  url: z.string(),
  description: z.string().trim().max(1000, 'Описание: до 1000 символов').default(''),
});

export async function addDepartmentResource(q: Queryable, a: Actor, slug: string, input: z.input<typeof resourceSchema>) {
  const d = await getDepartment(q, slug);
  const r = parse(resourceSchema, input);
  assertDept(canContributeDept(a, slug));
  const url = safeHttpUrl(r.url, { field: 'Ссылка' });
  const row = await rlsOne<{ id: string }>(q, a,
    `insert into resources (department_id, title, url, description, kind, created_by) values ($1, $2, $3, $4, 'link', $5) returning id`,
    [d.id, r.title, url, r.description, a.id]);
  await deptAudit(q, a, slug, 'resource.add', { resourceId: row.id, title: r.title });
}

export async function deleteDepartmentResource(q: Queryable, a: Actor, slug: string, id: string) {
  const d = await getDepartment(q, slug);
  assertDept(canContributeDept(a, slug));
  const row = await rlsOne<{ title: string }>(q, a,
    `delete from resources where id = $1 and department_id = $2 returning title`, [id, d.id]);
  await deptAudit(q, a, slug, 'resource.delete', { resourceId: id, title: row.title });
}

// ───────────── Events ─────────────

const eventSchema = z.object({
  title: text(2, 160, 'Название'),
  description: z.string().trim().max(4000, 'Описание: до 4000 символов').default(''),
  startLocal: z.string().min(1, 'Укажите дату и время'),
  durationMin: z.number({ message: 'Укажите длительность' }).int().min(15, 'Длительность: от 15 минут').max(720, 'Длительность: до 12 часов'),
  audience: z.enum(['department', 'all']),
  format: z.enum(['online', 'offline']),
  location: z.string().trim().max(300, 'Место: до 300 символов').default(''),
  meetingUrl: z.string().trim().default(''),
  capacity: z.number().int().positive().optional(),
  requiresRegistration: z.boolean().default(false),
});

/** Who may publish an event open to the whole community: the Events team, CEO, Platform admin. */
export const canPublishGeneralEvents = (a: Actor) =>
  Boolean(deptRole(a, 'events')) || isPlatformAdmin(a) || hasRole(a, 'ceo');

export async function createDepartmentEvent(q: Queryable, a: Actor, slug: string, input: z.input<typeof eventSchema>) {
  const d = await getDepartment(q, slug);
  const e = parse(eventSchema, input);
  const general = e.audience === 'all';
  assertDept(general ? (slug === 'events' && canPublishGeneralEvents(a)) || isPlatformAdmin(a) || hasRole(a, 'ceo') : canManageDept(a, slug));
  const start = parseKzLocal(e.startLocal);
  if (!start) throw invalid('Некорректная дата и время');
  if (start.getTime() < Date.now() - 60_000) throw invalid('Мероприятие не может начинаться в прошлом');
  const end = new Date(start.getTime() + e.durationMin * 60_000);
  const url = e.meetingUrl ? safeHttpUrl(e.meetingUrl, { field: 'Ссылка на встречу' }) : null;
  if (e.format === 'offline' && !e.location) throw invalid('Укажите место проведения');
  const row = await rlsOne<{ id: string }>(q, a,
    `insert into events (kind, title, description, audience, department_id, organizer_id, starts_at, ends_at, meeting_url,
                         meeting_format, location, capacity, requires_registration, created_by)
     values ('general', $1, $2, $3, $4, $5, $6, $7, $8, $9, nullif($10, ''), $11, $12, $5) returning id`,
    [e.title, e.description, e.audience, d.id, a.id, start, end, url, e.format, e.location, e.capacity ?? null, e.requiresRegistration]);
  await deptAudit(q, a, slug, 'event.create', { eventId: row.id, title: e.title, audience: e.audience });
  await scheduleMeetingReminders(q, { id: row.id, starts_at: start });
  if (!general) {
    await notify(q, (await eventAudience(q, row.id)).filter((id) => id !== a.id), {
      kind: 'meeting_new', title: `Новая встреча: ${e.title}`, body: `${formatDateTime(start)} (Астана)`,
      link: `/app/calendar/${row.id}`, dedupeKey: `meeting_new:${row.id}`,
    });
  }
  return row.id;
}

export async function cancelDepartmentEvent(q: Queryable, a: Actor, slug: string, id: string, reason: string) {
  const d = await getDepartment(q, slug);
  assertDept(canManageDept(a, slug) || (slug === 'events' && canPublishGeneralEvents(a)));
  const why = parse(text(3, 300, 'Причина'), reason);
  const row = await rlsOne<{ title: string }>(q, a,
    `update events set status = 'cancelled', cancelled_at = now(), cancel_reason = $3
      where id = $1 and department_id = $2 and status = 'scheduled' returning title`, [id, d.id, why]);
  await deptAudit(q, a, slug, 'event.cancel', { eventId: id, title: row.title, reason: why });
  await cancelJobs(q, 'event', id); // reminders stop
  await notify(q, (await eventAudience(q, id)).filter((userId) => userId !== a.id), {
    kind: 'meeting_cancelled', title: `Отменено: ${row.title}`, body: why, link: `/app/calendar/${id}`,
    dedupeKey: `meeting_cancelled:${id}`,
  });
}
