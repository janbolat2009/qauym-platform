import type { Queryable } from './db/client';
import { forbidden } from './errors';

/**
 * QAUYM access model.
 *
 * Three independent layers; a person can hold any combination of them:
 *  1. Organisational roles (organization_role_assignments): CEO, Chief of Staff, Curator,
 *     Platform Administrator (technical), Support Agent. Legacy rows (operations_admin,
 *     technical_admin) are kept for audit; operations_admin still maps to program operations.
 *  2. Department membership (department_memberships): Head or Member of one of six departments.
 *  3. Study roles: Mentor of a Pod (mentor_assignments), Participant of a Pod (pod_memberships).
 *
 * The server checks capabilities here; the database re-checks department-scoped writes with
 * RLS (db/migrations/0014_organization.sql). Keep both in sync.
 */
export type OrgRole = 'ceo' | 'chief_of_staff' | 'curator' | 'platform_admin' | 'operations_admin' | 'support_agent' | 'technical_admin';
export type DeptSlug = 'operations_programs' | 'mass_media' | 'partnerships' | 'hr' | 'events' | 'tech_staff';
export type DeptRole = 'head' | 'staff';
export type Exam = 'SAT' | 'IELTS' | 'AP' | 'NUET';
export const EXAMS: Exam[] = ['SAT', 'IELTS', 'AP', 'NUET'];

export const DEPARTMENTS: { slug: DeptSlug; name: string; short: string }[] = [
  { slug: 'operations_programs', name: 'Operations and Programs', short: 'Operations' },
  { slug: 'mass_media', name: 'Mass Media', short: 'Media' },
  { slug: 'partnerships', name: 'Partnerships', short: 'Partnerships' },
  { slug: 'hr', name: 'HR', short: 'HR' },
  { slug: 'events', name: 'Events', short: 'Events' },
  { slug: 'tech_staff', name: 'Tech and Staff', short: 'Tech' },
];
export const isDeptSlug = (s: string): s is DeptSlug => DEPARTMENTS.some((d) => d.slug === s);

/** Rights a Curator can be given one by one (organization_role_assignments.permissions). */
export const CURATOR_PERMISSIONS = {
  'org.overview': 'Обзор организации',
  'departments.view': 'Просмотр департаментов',
  'programs.view': 'Программы и заявки',
  'reports.view': 'Отчёты',
  comment: 'Комментарии и рекомендации',
} as const;
export type CuratorPermission = keyof typeof CURATOR_PERMISSIONS;
export const isCuratorPermission = (s: string): s is CuratorPermission => s in CURATOR_PERMISSIONS;

/** `id` is the membership row; `departmentId` is the department itself. */
export interface DeptMembership { id: string; departmentId: string; slug: DeptSlug; name: string; role: DeptRole }

export interface Actor {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  email: string | null;
  /** Synthetic fixture profile (isolated test databases only). Never mixed with real people. */
  isDemo: boolean;
  onboarded: boolean;
  examTracks: Exam[];
  orgRoles: OrgRole[];
  curatorPermissions: CuratorPermission[];
  departments: DeptMembership[];
  mentorPodIds: string[];
  memberPodIds: string[];
}

export const ORG_ROLE_LABELS: Record<OrgRole, string> = {
  ceo: 'CEO',
  chief_of_staff: 'Chief of Staff',
  curator: 'Curator',
  platform_admin: 'Platform Administrator',
  operations_admin: 'Operations (legacy)',
  support_agent: 'Support Agent',
  technical_admin: 'Technical (legacy)',
};
export const DEPT_ROLE_LABELS: Record<DeptRole, string> = { head: 'Head', staff: 'Member' };

/** Roles that may be granted through the interface (legacy roles are never granted again). */
export const ASSIGNABLE_ORG_ROLES: OrgRole[] = ['ceo', 'chief_of_staff', 'curator', 'platform_admin', 'support_agent'];

export type Capability =
  // study operations (Operations and Programs)
  | 'ops.pods.manage' | 'ops.pods.view' | 'ops.pods.members.manage' | 'ops.feedback.archive' | 'ops.academic.view_all'
  | 'ops.banks.manage' | 'ops.reports.manage' | 'ops.feedback.read' | 'ops.ratings.manage' | 'ops.participant_stats'
  | 'programs.manage' | 'programs.view_all' | 'applications.review'
  // organisation
  | 'org.overview' | 'org.structure.manage' | 'org.people.view' | 'org.invite' | 'org.roles.assign'
  | 'org.roles.assign_technical' | 'org.tasks.cross_department' | 'org.reports.view' | 'org.comment'
  | 'departments.view_all'
  // content and events
  | 'content.announcements.publish' | 'content.lessons.publish_all' | 'events.general.manage'
  // support and platform
  | 'support.queue.operations' | 'support.queue.technical' | 'admin.audit.read' | 'admin.integrations';

const OPS_HEAD: Capability[] = [
  'ops.pods.manage', 'ops.pods.view', 'ops.pods.members.manage', 'ops.academic.view_all', 'ops.banks.manage',
  'ops.reports.manage', 'ops.feedback.read', 'ops.feedback.archive', 'ops.ratings.manage', 'ops.participant_stats',
  'programs.manage', 'programs.view_all', 'applications.review', 'content.lessons.publish_all', 'support.queue.operations',
];
const OPS_MEMBER: Capability[] = [
  'ops.pods.view', 'ops.pods.members.manage', 'ops.academic.view_all', 'ops.participant_stats', 'ops.reports.manage',
  'programs.manage', 'programs.view_all', 'applications.review',
];
const SUPPORT: Capability[] = [
  'ops.pods.view', 'ops.pods.members.manage', 'ops.academic.view_all', 'ops.participant_stats',
  'ops.reports.manage', 'ops.feedback.read', 'support.queue.operations', 'support.queue.technical',
];
const CEO: Capability[] = [
  'org.overview', 'org.structure.manage', 'org.people.view', 'org.invite', 'org.roles.assign', 'org.reports.view',
  'org.tasks.cross_department', 'org.comment', 'departments.view_all', 'content.announcements.publish',
  'events.general.manage', 'programs.manage', 'programs.view_all', 'applications.review', 'admin.audit.read',
  'ops.pods.view', 'ops.academic.view_all', 'ops.participant_stats',
];
const CHIEF_OF_STAFF: Capability[] = [
  'org.overview', 'org.people.view', 'org.tasks.cross_department', 'org.reports.view', 'org.comment',
  'departments.view_all', 'programs.view_all', 'ops.pods.view',
];
const CURATOR_CAPS: Record<CuratorPermission, Capability[]> = {
  'org.overview': ['org.overview'],
  'departments.view': ['departments.view_all'],
  'programs.view': ['programs.view_all'],
  'reports.view': ['org.reports.view'],
  comment: ['org.comment'],
};
const ALL: Capability[] = [...new Set<Capability>([
  ...OPS_HEAD, ...SUPPORT, ...CEO, ...CHIEF_OF_STAFF, 'org.roles.assign_technical', 'admin.integrations',
  'content.announcements.publish', 'events.general.manage',
])];

const capCache = new WeakMap<Actor, Set<Capability>>();

export function capabilities(a: Actor): Set<Capability> {
  const cached = capCache.get(a);
  if (cached) return cached;
  const caps = new Set<Capability>();
  const add = (list: Capability[]) => list.forEach((c) => caps.add(c));
  const r = new Set(a.orgRoles);
  if (r.has('platform_admin')) add(ALL);
  if (r.has('ceo')) add(CEO);
  if (r.has('chief_of_staff')) add(CHIEF_OF_STAFF);
  if (r.has('curator')) a.curatorPermissions.forEach((p) => add(CURATOR_CAPS[p] ?? []));
  if (r.has('operations_admin')) add(OPS_HEAD);
  if (r.has('support_agent')) add(SUPPORT);
  for (const d of a.departments) {
    if (d.role === 'head') caps.add('org.invite');
    if (d.slug === 'operations_programs') add(d.role === 'head' ? OPS_HEAD : OPS_MEMBER);
    if (d.slug === 'mass_media') caps.add('content.announcements.publish');
    if (d.slug === 'events') caps.add('events.general.manage');
    if (d.slug === 'hr' && d.role === 'head') caps.add('org.people.view');
    if (d.slug === 'tech_staff' && d.role === 'head') add(['support.queue.technical', 'admin.audit.read']);
  }
  capCache.set(a, caps);
  return caps;
}

export const can = (a: Actor, c: Capability) => capabilities(a).has(c);
export function assertCan(a: Actor, c: Capability) {
  if (!can(a, c)) throw forbidden();
}
export const hasRole = (a: Actor, r: OrgRole) => a.orgRoles.includes(r);
export const isPlatformAdmin = (a: Actor) => hasRole(a, 'platform_admin');

// ───────────── Departments ─────────────
export function deptRole(a: Actor, slug: string): DeptRole | null {
  return a.departments.find((d) => d.slug === slug)?.role ?? null;
}
/** Read a department workspace: its members, or leadership with an organisation-wide view. */
export const canViewDept = (a: Actor, slug: string) => Boolean(deptRole(a, slug)) || can(a, 'departments.view_all');
/** Manage team, projects, announcements, resources: the Head of THIS department, CEO, Platform admin. */
export const canManageDept = (a: Actor, slug: string) =>
  deptRole(a, slug) === 'head' || isPlatformAdmin(a) || hasRole(a, 'ceo');
/** Create and assign tasks: department managers plus Chief of Staff (cross-department coordination). */
export const canManageDeptTasks = (a: Actor, slug: string) => canManageDept(a, slug) || hasRole(a, 'chief_of_staff');
/** Members add materials and update their own tasks. */
export const canContributeDept = (a: Actor, slug: string) => Boolean(deptRole(a, slug)) || canManageDept(a, slug);
export function assertDept(ok: boolean) {
  if (!ok) throw forbidden('Нет прав для этого департамента');
}

// ───────────── Core team ─────────────
/** Founders (CEO, Chief of Staff) and every current Head: they receive the weekly meeting. */
export const isCoreTeam = (a: Actor) =>
  hasRole(a, 'ceo') || hasRole(a, 'chief_of_staff') || a.departments.some((d) => d.role === 'head');
export const canManageCore = (a: Actor) => hasRole(a, 'ceo') || hasRole(a, 'chief_of_staff') || isPlatformAdmin(a);
export const canViewCore = (a: Actor) => isCoreTeam(a) || canManageCore(a);
export function assertCanManageCore(a: Actor) {
  if (!canManageCore(a)) throw forbidden('Расписанием core team управляют CEO, Chief of Staff и администратор платформы');
}

// ───────────── Study Pods ─────────────
export const isOps = (a: Actor) => can(a, 'ops.pods.manage');
export const canInspectPods = (a: Actor) => can(a, 'ops.pods.view');
export const isMentorOf = (a: Actor, podId: string) => a.mentorPodIds.includes(podId);
export const isMemberOf = (a: Actor, podId: string) => a.memberPodIds.includes(podId);
/** Mentor rights on a Pod: its active mentor, or Operations acting under its own name. */
export const canManagePod = (a: Actor, podId: string) => isMentorOf(a, podId) || isOps(a);
export function assertCanManagePod(a: Actor, podId: string) {
  if (!canManagePod(a, podId)) throw forbidden('Это действие доступно ментору этого Pod или Operations');
}
export const canViewPod = (a: Actor, podId: string) => isMemberOf(a, podId) || canManagePod(a, podId);
export function assertCanViewPod(a: Actor, podId: string) {
  if (!canViewPod(a, podId)) throw forbidden('Нет доступа к этому Pod');
}

// ───────────── Labels and workspaces ─────────────
/** Coarse study-side role kept for the Study Pods workspace and tests. */
export type PlatformRole = 'admin' | 'support_agent' | 'mentor' | 'participant';
export function platformRole(a: Actor): PlatformRole {
  if (isOps(a)) return 'admin';
  if (a.orgRoles.includes('support_agent')) return 'support_agent';
  return a.mentorPodIds.length ? 'mentor' : 'participant';
}
export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  admin: 'Operations', support_agent: 'Support Agent', mentor: 'Mentor', participant: 'Participant',
};

/** Every role a person holds, most senior first — for profile chips and the user menu. */
export function roleLabels(a: Actor): string[] {
  const order: OrgRole[] = ['ceo', 'chief_of_staff', 'platform_admin', 'curator', 'support_agent'];
  const out = order.filter((r) => a.orgRoles.includes(r)).map((r) => ORG_ROLE_LABELS[r]);
  for (const d of a.departments) out.push(d.role === 'head' ? `Head of ${d.name}` : `${DEPT_ROLE_LABELS[d.role]}, ${d.name}`);
  if (a.mentorPodIds.length) out.push('Mentor');
  if (a.memberPodIds.length || !out.length) out.push('Participant');
  return out;
}
export const primaryRoleLabel = (a: Actor) => roleLabels(a)[0];

export interface Workspace { key: string; label: string; hint: string; href: string; kind: 'personal' | 'org' | 'department' | 'ops' | 'mentor' | 'admin' }

/** Work areas the person can switch between. Each page re-checks access on the server. */
export function workspaces(a: Actor): Workspace[] {
  const list: Workspace[] = [{ key: 'personal', label: 'Мой кабинет', hint: 'Обзор, программы, мероприятия', href: '/app', kind: 'personal' }];
  if (can(a, 'org.overview') || can(a, 'departments.view_all')) {
    list.push({ key: 'org', label: 'Организация', hint: 'Департаменты, задачи, отчёты', href: '/app/org', kind: 'org' });
  }
  for (const d of a.departments) {
    list.push({ key: `dept:${d.slug}`, label: d.name, hint: d.role === 'head' ? 'Head департамента' : 'Сотрудник', href: `/app/departments/${d.slug}`, kind: 'department' });
  }
  if (canInspectPods(a)) list.push({ key: 'ops', label: 'Study Pods', hint: 'Поды, составы, отчёты', href: '/app/ops', kind: 'ops' });
  if (a.mentorPodIds.length) list.push({ key: 'mentor', label: 'Менторство', hint: `Группы: ${a.mentorPodIds.length}`, href: '/app/mentor', kind: 'mentor' });
  if (isPlatformAdmin(a) || can(a, 'admin.audit.read')) list.push({ key: 'admin', label: 'Администрирование', hint: 'Доступы, аудит, интеграции', href: '/app/admin', kind: 'admin' });
  return list;
}

/** Where a person lands after signing in: a single-department Head goes straight to the department. */
export function homePath(a: Actor): string {
  if (can(a, 'org.overview')) return '/app';
  const heads = a.departments.filter((d) => d.role === 'head');
  if (heads.length === 1) return `/app/departments/${heads[0].slug}`;
  if (a.mentorPodIds.length && !a.memberPodIds.length && !a.departments.length) return '/app/mentor';
  return '/app';
}

export const hasStaffWorkspace = (a: Actor) => workspaces(a).length > 1;

export async function loadActor(q: Queryable, userId: string): Promise<Actor | null> {
  const [p] = await q.query(
    `select id, display_name, avatar_url, email, is_demo, onboarded_at, exam_tracks from profiles where id = $1`,
    [userId],
  );
  if (!p) return null;
  const [roles, depts, mentor, member] = await Promise.all([
    q.query<{ role: OrgRole; permissions: string[] }>(
      `select role, permissions from organization_role_assignments where user_id = $1 and revoked_at is null`, [userId]),
    q.query<DeptMembership>(
      `select m.id, d.id as "departmentId", d.slug, d.name, m.role from department_memberships m join departments d on d.id = m.department_id
        where m.user_id = $1 and m.ended_at is null and d.archived_at is null order by d.sort_order`, [userId]),
    q.query<{ pod_id: string }>(
      `select ma.pod_id from mentor_assignments ma join pods p on p.id = ma.pod_id
        where ma.mentor_id = $1 and ma.ended_at is null and p.archived_at is null`, [userId]),
    q.query<{ pod_id: string }>(
      `select pm.pod_id from pod_memberships pm join pods p on p.id = pm.pod_id
        where pm.user_id = $1 and pm.left_at is null and p.archived_at is null`, [userId]),
  ]);
  const curator = roles.filter((r) => r.role === 'curator').flatMap((r) => r.permissions ?? []);
  return {
    id: p.id,
    displayName: p.display_name,
    avatarUrl: p.avatar_url,
    email: p.email ?? null,
    isDemo: p.is_demo,
    onboarded: Boolean(p.onboarded_at),
    examTracks: p.exam_tracks ?? [],
    orgRoles: [...new Set(roles.map((r) => r.role))],
    curatorPermissions: [...new Set(curator.filter(isCuratorPermission))],
    departments: depts.filter((d) => isDeptSlug(d.slug)),
    mentorPodIds: mentor.map((r) => r.pod_id),
    memberPodIds: member.map((r) => r.pod_id),
  };
}
