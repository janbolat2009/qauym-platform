import 'server-only';
import { z } from 'zod';
import { withRls, type Queryable } from '../db/client';
import {
  assertCan, assertCanManagePod, can, canManageDept, deptRole, hasRole, isCuratorPermission, isDeptSlug, isPlatformAdmin,
  type Actor, type OrgRole,
} from '../authz';
import { conflict, forbidden, invalid, notFound } from '../errors';
import { audit, notify } from '../platform';
import { parse, text } from '../validation';
import { getDepartment } from './departments';

/*
 * Organisation level: leadership overview, people directory, invitations and role assignment.
 * Role and invitation writes run under row-level security (withRls) as the acting person.
 */

/** Live aggregates only: no submissions, chats or private feedback reach leadership views. */
export async function orgOverview(q: Queryable, a: Actor) {
  if (!can(a, 'org.overview') && !can(a, 'departments.view_all')) throw forbidden();
  const [m] = await q.query(
    `select (select count(*)::int from profiles where onboarded_at is not null and not is_demo) as people,
            (select count(*)::int from profiles where not is_demo and last_seen_at > now() - interval '7 days') as active_7d,
            (select count(*)::int from department_tasks where status <> 'done') as open_tasks,
            (select count(*)::int from department_tasks where status <> 'done' and due_date < (now() + interval '5 hours')::date) as overdue_tasks,
            (select count(*)::int from department_tasks where status = 'done' and completed_at > now() - interval '7 days') as done_7d,
            (select count(*)::int from department_projects where status = 'active') as active_projects,
            (select count(*)::int from events where status = 'scheduled' and starts_at between now() and now() + interval '30 days') as events_30d,
            (select count(*)::int from programs where status in ('open','active')) as programs_live,
            (select count(*)::int from applications where status = 'submitted') as applications_pending,
            (select count(*)::int from invitations where accepted_at is null and revoked_at is null and expires_at > now()) as invitations_open`);
  return m as Record<string, number>;
}

/** Overdue and blocked work across departments, for CEO / Chief of Staff. */
export async function attentionTasks(q: Queryable, a: Actor, limit = 12) {
  if (!can(a, 'org.overview') && !can(a, 'departments.view_all')) throw forbidden();
  return q.query(
    `select t.id, t.title, t.status, t.priority, t.due_date, d.name as dept_name, d.slug as dept_slug, p.display_name as assignee
       from department_tasks t left join departments d on d.id = t.department_id left join profiles p on p.id = t.assignee_id
      where t.status <> 'done' and (t.status = 'blocked' or t.priority = 'urgent' or t.due_date < (now() + interval '5 hours')::date)
      order by (t.status = 'blocked') desc, t.due_date nulls last limit $1`, [limit]);
}

/** Cross-department tasks (no department) that Chief of Staff coordinates. */
export async function crossDepartmentTasks(q: Queryable, a: Actor) {
  assertCan(a, 'org.tasks.cross_department');
  return q.query(
    `select t.id, t.title, t.status, t.priority, t.due_date, p.display_name as assignee
       from department_tasks t left join profiles p on p.id = t.assignee_id
      where t.department_id is null order by (t.status = 'done'), t.due_date nulls last limit 100`);
}

const crossTaskSchema = z.object({
  title: text(2, 160, 'Название'),
  description: z.string().trim().max(4000).default(''),
  assigneeId: z.string().uuid().optional().or(z.literal('')),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
});

export async function createCrossTask(q: Queryable, a: Actor, input: z.input<typeof crossTaskSchema>) {
  assertCan(a, 'org.tasks.cross_department');
  const t = parse(crossTaskSchema, input);
  const rows = await withRls(q, a.id, () => q.query<{ id: string }>(
    `insert into department_tasks (department_id, title, description, assignee_id, due_date, priority, created_by)
     values (null, $1, $2, $3, $4, $5, $6) returning id`,
    [t.title, t.description, t.assigneeId || null, t.dueDate || null, t.priority, a.id]));
  if (!rows[0]) throw forbidden();
  await audit(q, a.id, 'task.create', { type: 'task', id: rows[0].id }, { title: t.title, crossDepartment: true });
  if (t.assigneeId && t.assigneeId !== a.id) {
    await notify(q, [t.assigneeId], { kind: 'task_assigned', title: `Новая задача: ${t.title}`, link: `/app/tasks/${rows[0].id}` });
  }
  return rows[0].id;
}

// ───────────── People directory ─────────────

export const canViewPeople = (a: Actor) => can(a, 'org.people.view') || can(a, 'org.roles.assign') || can(a, 'org.invite');

export async function people(q: Queryable, a: Actor, search = '') {
  if (!canViewPeople(a)) throw forbidden();
  const term = search.trim().slice(0, 80).replace(/[%_\\]/g, '');
  return q.query(
    `select p.id, p.display_name, p.avatar_url, p.headline, p.email, p.created_at, p.last_seen_at, p.discord_membership,
            coalesce((select array_agg(r.role order by r.role) from organization_role_assignments r
                       where r.user_id = p.id and r.revoked_at is null), '{}') as roles,
            coalesce((select json_agg(json_build_object('slug', d.slug, 'name', d.name, 'role', m.role) order by d.sort_order)
                        from department_memberships m join departments d on d.id = m.department_id
                       where m.user_id = p.id and m.ended_at is null and d.archived_at is null), '[]') as departments
       from profiles p
      where not p.is_demo and p.onboarded_at is not null
        and ($1 = '' or p.display_name ilike '%' || $1 || '%' or coalesce(p.email, '') ilike '%' || $1 || '%')
      order by p.display_name limit 300`, [term]);
}

/** Public profile: only what the person chose to show. */
export async function publicProfile(q: Queryable, id: string) {
  const [p] = await q.query(
    `select id, display_name, avatar_url, headline, bio, profile_public, exam_tracks from profiles
      where id = $1 and not is_demo and onboarded_at is not null`, [id]);
  if (!p || !p.profile_public) throw notFound('Профиль не найден');
  const depts = await q.query(
    `select d.slug, d.name, m.role, m.title from department_memberships m join departments d on d.id = m.department_id
      where m.user_id = $1 and m.ended_at is null and d.archived_at is null order by d.sort_order`, [id]);
  const roles = await q.query<{ role: OrgRole }>(
    `select role from organization_role_assignments where user_id = $1 and revoked_at is null and role in ('ceo','chief_of_staff','curator')`, [id]);
  return { profile: p, departments: depts, roles: roles.map((r) => r.role) };
}

// ───────────── Role assignment ─────────────

/** Which organisational roles this person may grant: Platform admin — any; CEO — Chief of Staff and Curator. */
export function grantableRoles(a: Actor): OrgRole[] {
  if (isPlatformAdmin(a)) return ['ceo', 'chief_of_staff', 'curator', 'platform_admin', 'support_agent'];
  if (hasRole(a, 'ceo')) return ['chief_of_staff', 'curator'];
  return [];
}

export async function roleAssignments(q: Queryable, a: Actor) {
  if (!canViewPeople(a)) throw forbidden();
  return q.query(
    `select r.id, r.role, r.permissions, r.granted_at, r.note, p.id as user_id, p.display_name, p.avatar_url,
            g.display_name as granted_by_name
       from organization_role_assignments r join profiles p on p.id = r.user_id left join profiles g on g.id = r.granted_by
      where r.revoked_at is null order by r.role, p.display_name`);
}

const grantSchema = z.object({
  userId: z.string().uuid('Выберите человека'),
  role: z.enum(['ceo', 'chief_of_staff', 'curator', 'platform_admin', 'support_agent']),
  permissions: z.array(z.string()).default([]),
  note: z.string().trim().max(300).default(''),
});

export async function grantOrgRole(q: Queryable, a: Actor, input: z.input<typeof grantSchema>) {
  const g = parse(grantSchema, input);
  if (!grantableRoles(a).includes(g.role)) throw forbidden('Эту роль вы назначить не можете');
  if (g.userId === a.id) throw invalid('Нельзя назначить роль самому себе');
  const permissions = g.role === 'curator' ? g.permissions.filter(isCuratorPermission) : [];
  if (g.role === 'curator' && !permissions.length) throw invalid('Отметьте хотя бы одно право куратора');
  const [target] = await q.query(`select display_name from profiles where id = $1 and not is_demo and onboarded_at is not null`, [g.userId]);
  if (!target) throw notFound('Человек не найден');
  const [dup] = await q.query(`select 1 from organization_role_assignments where user_id = $1 and role = $2 and revoked_at is null`, [g.userId, g.role]);
  if (dup) throw conflict('Роль уже назначена');
  const rows = await withRls(q, a.id, () => q.query<{ id: string }>(
    `insert into organization_role_assignments (user_id, role, permissions, granted_by, note) values ($1, $2, $3, $4, nullif($5, '')) returning id`,
    [g.userId, g.role, permissions, a.id, g.note]));
  if (!rows[0]) throw forbidden();
  await audit(q, a.id, 'role.grant', { type: 'profile', id: g.userId }, { role: g.role, permissions, name: target.display_name });
  await notify(q, [g.userId], { kind: 'role', title: `Вам назначена роль: ${g.role === 'chief_of_staff' ? 'Chief of Staff' : g.role}`, link: '/app' });
}

export async function revokeOrgRole(q: Queryable, a: Actor, assignmentId: string) {
  const [r] = await q.query(
    `select r.id, r.user_id, r.role, p.display_name from organization_role_assignments r join profiles p on p.id = r.user_id
      where r.id = $1 and r.revoked_at is null`, [assignmentId]);
  if (!r) throw notFound('Назначение не найдено');
  if (r.user_id === a.id) throw invalid('Нельзя снять роль с самого себя');
  if (!grantableRoles(a).includes(r.role)) throw forbidden('Эту роль вы снять не можете');
  const rows = await withRls(q, a.id, () => q.query(
    `update organization_role_assignments set revoked_at = now(), revoked_by = $2 where id = $1 and revoked_at is null returning id`,
    [assignmentId, a.id]));
  if (!rows[0]) throw forbidden();
  await audit(q, a.id, 'role.revoke', { type: 'profile', id: r.user_id }, { role: r.role, name: r.display_name });
}

// ───────────── Invitations (verified email → roles after sign-in) ─────────────

export const canInvite = (a: Actor) => isPlatformAdmin(a) || hasRole(a, 'ceo') || a.departments.some((d) => d.role === 'head');

export async function invitationsList(q: Queryable, a: Actor) {
  if (!canInvite(a)) throw forbidden();
  const all = isPlatformAdmin(a) || hasRole(a, 'ceo');
  const headOf = a.departments.filter((d) => d.role === 'head').map((d) => d.slug);
  return q.query(
    `select i.id, i.email, i.org_role, i.department_role, i.title, i.created_at, i.expires_at, i.accepted_at, i.revoked_at,
            (i.expires_at <= now()) as expired, d.slug as dept_slug, d.name as dept_name, inv.display_name as invited_by_name, acc.display_name as accepted_by_name
       from invitations i left join departments d on d.id = i.department_id
       left join profiles inv on inv.id = i.invited_by left join profiles acc on acc.id = i.accepted_by
      where $1 or i.invited_by = $2 or d.slug = any($3::text[])
      order by (i.accepted_at is null and i.revoked_at is null and i.expires_at > now()) desc, i.created_at desc limit 200`,
    [all, a.id, headOf]);
}

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email('Введите корректный email').max(254),
  orgRole: z.enum(['ceo', 'chief_of_staff', 'curator', 'platform_admin', 'support_agent']).optional().or(z.literal('')),
  permissions: z.array(z.string()).default([]),
  departmentSlug: z.string().optional().or(z.literal('')),
  departmentRole: z.enum(['head', 'staff']).optional().or(z.literal('')),
  title: z.string().trim().max(120).default(''),
  note: z.string().trim().max(500).default(''),
});

export async function createInvitation(q: Queryable, a: Actor, input: z.input<typeof inviteSchema>) {
  const i = parse(inviteSchema, input);
  if (!i.orgRole && !i.departmentSlug) throw invalid('Выберите роль или департамент');
  if (i.orgRole && !grantableRoles(a).includes(i.orgRole)) throw forbidden('Эту роль вы назначить не можете');
  let deptId: string | null = null;
  if (i.departmentSlug) {
    if (!isDeptSlug(i.departmentSlug)) throw invalid('Неизвестный департамент');
    const role = i.departmentRole || 'staff';
    if (role === 'head' && !(isPlatformAdmin(a) || hasRole(a, 'ceo'))) throw forbidden('Head назначают CEO или Platform Administrator');
    if (role === 'staff' && !canManageDept(a, i.departmentSlug)) throw forbidden('Приглашать в департамент может его Head');
    deptId = (await getDepartment(q, i.departmentSlug)).id;
  }
  const permissions = i.orgRole === 'curator' ? i.permissions.filter(isCuratorPermission) : [];
  if (i.orgRole === 'curator' && !permissions.length) throw invalid('Отметьте хотя бы одно право куратора');
  const [open] = await q.query(
    `select 1 from invitations where lower(email) = $1 and accepted_at is null and revoked_at is null and expires_at > now()
        and org_role is not distinct from $2 and department_id is not distinct from $3`,
    [i.email, i.orgRole || null, deptId]);
  if (open) throw conflict('Такое приглашение уже действует');
  const rows = await withRls(q, a.id, () => q.query<{ id: string }>(
    `insert into invitations (email, org_role, curator_permissions, department_id, department_role, title, note, invited_by)
     values ($1, $2, $3, $4, $5, nullif($6, ''), nullif($7, ''), $8) returning id`,
    [i.email, i.orgRole || null, permissions, deptId, deptId ? (i.departmentRole || 'staff') : null, i.title, i.note, a.id]));
  if (!rows[0]) throw forbidden();
  await audit(q, a.id, 'invitation.create', i.departmentSlug ? { type: 'department', id: i.departmentSlug } : { type: 'invitation', id: rows[0].id },
    { invitationId: rows[0].id, orgRole: i.orgRole || null, departmentRole: deptId ? (i.departmentRole || 'staff') : null });
  // The email itself is not written to the audit log; the invitation row keeps it for matching.
  // If the person already has a profile with this verified email, the invitation is applied on their next sign-in.
  return rows[0].id;
}

export async function revokeInvitation(q: Queryable, a: Actor, id: string) {
  const rows = await withRls(q, a.id, () => q.query<{ id: string }>(
    `update invitations set revoked_at = now(), revoked_by = $2 where id = $1 and accepted_at is null and revoked_at is null returning id`,
    [id, a.id]));
  if (!rows[0]) throw forbidden('Приглашение нельзя отозвать');
  await audit(q, a.id, 'invitation.revoke', { type: 'invitation', id }, {});
}

// ───────────── Organisation-wide announcements (Mass Media, CEO, Platform admin) ─────────────

const annSchema = z.object({
  title: text(2, 160, 'Заголовок'),
  body: text(2, 4000, 'Текст'),
  audience: z.enum(['all', 'exam', 'pod', 'staff']),
  exam: z.enum(['SAT', 'IELTS', 'AP', 'NUET']).optional(),
  podId: z.string().uuid().optional().or(z.literal('')),
  pinned: z.boolean().default(false),
});

export async function publishAnnouncement(q: Queryable, a: Actor, input: z.input<typeof annSchema>) {
  const d = parse(annSchema, input);
  if (d.audience === 'pod' && d.podId && !can(a, 'content.announcements.publish')) assertCanManagePod(a, d.podId);
  else assertCan(a, 'content.announcements.publish');
  if (d.audience === 'exam' && !d.exam) throw invalid('Выберите экзамен');
  if (d.audience === 'pod' && !d.podId) throw invalid('Выберите Pod');
  const [ann] = await q.query(
    `insert into announcements (title, body, audience, exam, pod_id, author_id, pinned) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [d.title, d.body, d.audience, d.audience === 'exam' ? d.exam : null, d.audience === 'pod' ? d.podId : null, a.id, d.pinned]);
  await audit(q, a.id, 'announcement.publish', { type: 'announcement', id: ann.id }, { audience: d.audience });
  const recipients = await q.query<{ id: string }>(
    `select p.id from profiles p where p.onboarded_at is not null and not p.is_demo and p.id <> $4 and (
       $1 = 'all' or ($1 = 'exam' and $2 = any(p.exam_tracks))
       or ($1 = 'pod' and exists (select 1 from pod_memberships m where m.user_id = p.id and m.pod_id = $3 and m.left_at is null))
       or ($1 = 'staff' and (exists (select 1 from department_memberships m where m.user_id = p.id and m.ended_at is null)
                            or exists (select 1 from organization_role_assignments r where r.user_id = p.id and r.revoked_at is null))))`,
    [d.audience, d.exam ?? null, d.podId || null, a.id]);
  await notify(q, recipients.map((r) => r.id), { kind: 'announcement', title: d.title, body: d.body.slice(0, 200), link: '/app/announcements', dedupeKey: `announcement:${ann.id}` });
  return ann.id as string;
}

/** Announcements this person should see: organisation-wide, their exams, Pods, departments, staff. */
export async function announcementsFor(q: Queryable, a: Actor, limit = 5) {
  const podIds = [...new Set([...a.memberPodIds, ...a.mentorPodIds])];
  const staff = a.departments.length > 0 || a.orgRoles.length > 0;
  return q.query(
    `select an.id, an.title, an.body, an.audience, an.pinned, an.published_at, p.display_name as author, p.avatar_url as author_avatar,
            d.name as dept_name, d.slug as dept_slug
       from announcements an left join profiles p on p.id = an.author_id left join departments d on d.id = an.department_id
      where an.audience = 'all' or (an.audience = 'exam' and an.exam = any($1::text[])) or (an.audience = 'pod' and an.pod_id = any($2::uuid[]))
         or (an.audience = 'department' and exists (select 1 from department_memberships m
               where m.department_id = an.department_id and m.user_id = $3 and m.ended_at is null))
         or (an.audience = 'staff' and $4)
      order by an.pinned desc, an.published_at desc limit $5`,
    [a.examTracks, podIds, a.id, staff, limit]);
}

export async function eventRegistrations(q: Queryable, a: Actor, eventId: string) {
  assertCan(a, 'events.general.manage');
  return q.query(
    `select r.status, r.updated_at, p.display_name from event_registrations r join profiles p on p.id = r.user_id
      where r.event_id = $1 order by r.status, p.display_name`, [eventId]);
}

export { deptRole };
