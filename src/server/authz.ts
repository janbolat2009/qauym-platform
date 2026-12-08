import type { Queryable } from './db/client';
import { forbidden } from './errors';

export type OrgRole = 'ceo' | 'chief_of_staff' | 'operations_admin' | 'support_agent' | 'technical_admin';
export type DeptSlug = 'media' | 'hr' | 'events' | 'mentorship' | 'program_operations';
export type Exam = 'SAT' | 'IELTS' | 'AP' | 'NUET';
export const EXAMS: Exam[] = ['SAT', 'IELTS', 'AP', 'NUET'];

export interface Actor {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  isDemo: boolean;
  onboarded: boolean;
  examTracks: Exam[];
  orgRoles: OrgRole[];
  departments: { slug: DeptSlug; role: 'head' | 'staff' }[];
  mentorPodIds: string[];
  memberPodIds: string[];
}

export const ORG_ROLE_LABELS: Record<OrgRole, string> = {
  ceo: 'CEO',
  chief_of_staff: 'Chief of Staff',
  operations_admin: 'Operations admin',
  support_agent: 'Support agent',
  technical_admin: 'Technical admin',
};

/**
 * Capabilities are the single source of truth for organisation-level rights.
 * Pod-scoped rights (mentor of THIS Pod) are checked with the helpers below.
 */
export type Capability =
  | 'ops.pods.manage'
  | 'ops.academic.view_all'
  | 'ops.banks.manage'
  | 'ops.reports.manage'
  | 'ops.feedback.read'
  | 'ops.ratings.manage'
  | 'ops.participant_stats'
  | 'org.overview'
  | 'org.tasks.cross_department'
  | 'org.roles.assign'
  | 'org.roles.assign_technical'
  | 'content.announcements.publish'
  | 'content.lessons.publish_all'
  | 'events.general.manage'
  | 'support.queue.operations'
  | 'support.queue.technical'
  | 'admin.audit.read'
  | 'admin.integrations';

const ROLE_CAPS: Record<OrgRole, Capability[]> = {
  operations_admin: [
    'ops.pods.manage', 'ops.academic.view_all', 'ops.banks.manage', 'ops.reports.manage',
    'ops.feedback.read', 'ops.ratings.manage', 'ops.participant_stats', 'content.announcements.publish',
    'content.lessons.publish_all', 'events.general.manage', 'support.queue.operations',
  ],
  ceo: ['org.overview', 'org.tasks.cross_department', 'org.roles.assign', 'admin.audit.read'],
  chief_of_staff: ['org.overview', 'org.tasks.cross_department'],
  support_agent: ['support.queue.operations', 'support.queue.technical'],
  technical_admin: ['support.queue.technical', 'admin.audit.read', 'admin.integrations', 'org.roles.assign_technical'],
};

const DEPT_CAPS: Partial<Record<DeptSlug, Capability[]>> = {
  media: ['content.announcements.publish', 'content.lessons.publish_all'],
  events: ['events.general.manage'],
};

export function capabilities(a: Actor): Set<Capability> {
  const caps = new Set<Capability>();
  for (const r of a.orgRoles) ROLE_CAPS[r].forEach((c) => caps.add(c));
  for (const d of a.departments) (DEPT_CAPS[d.slug] ?? []).forEach((c) => caps.add(c));
  return caps;
}

export const can = (a: Actor, c: Capability) => capabilities(a).has(c);

export function assertCan(a: Actor, c: Capability) {
  if (!can(a, c)) throw forbidden();
}

export const isOps = (a: Actor) => a.orgRoles.includes('operations_admin');
export const isMentorOf = (a: Actor, podId: string) => a.mentorPodIds.includes(podId);
export const isMemberOf = (a: Actor, podId: string) => a.memberPodIds.includes(podId);

/** Mentor rights on a Pod: its active mentor, or Operations acting under its own name. */
export function canManagePod(a: Actor, podId: string) {
  return isMentorOf(a, podId) || isOps(a);
}
export function assertCanManagePod(a: Actor, podId: string) {
  if (!canManagePod(a, podId)) throw forbidden('Это действие доступно ментору этого Pod или Operations');
}

export function canViewPod(a: Actor, podId: string) {
  return isMemberOf(a, podId) || canManagePod(a, podId);
}
export function assertCanViewPod(a: Actor, podId: string) {
  if (!canViewPod(a, podId)) throw forbidden('Нет доступа к этому Pod');
}

export function deptRole(a: Actor, slug: DeptSlug) {
  return a.departments.find((d) => d.slug === slug)?.role ?? null;
}

export function hasStaffWorkspace(a: Actor) {
  return a.orgRoles.length > 0 || a.departments.length > 0;
}

export async function loadActor(q: Queryable, userId: string): Promise<Actor | null> {
  const [p] = await q.query(
    `select id, display_name, avatar_url, is_demo, onboarded_at, exam_tracks from profiles where id = $1`,
    [userId],
  );
  if (!p) return null;
  const [roles, depts, mentor, member] = await Promise.all([
    q.query<{ role: OrgRole }>(
      `select role from organization_role_assignments where user_id = $1 and revoked_at is null`, [userId]),
    q.query<{ slug: DeptSlug; role: 'head' | 'staff' }>(
      `select d.slug, m.role from department_memberships m join departments d on d.id = m.department_id
        where m.user_id = $1 and m.ended_at is null`, [userId]),
    q.query<{ pod_id: string }>(
      `select ma.pod_id from mentor_assignments ma join pods p on p.id = ma.pod_id
        where ma.mentor_id = $1 and ma.ended_at is null and p.archived_at is null`, [userId]),
    q.query<{ pod_id: string }>(
      `select pm.pod_id from pod_memberships pm join pods p on p.id = pm.pod_id
        where pm.user_id = $1 and pm.left_at is null and p.archived_at is null`, [userId]),
  ]);
  return {
    id: p.id,
    displayName: p.display_name,
    avatarUrl: p.avatar_url,
    isDemo: p.is_demo,
    onboarded: Boolean(p.onboarded_at),
    examTracks: p.exam_tracks ?? [],
    orgRoles: roles.map((r) => r.role),
    departments: depts,
    mentorPodIds: mentor.map((r) => r.pod_id),
    memberPodIds: member.map((r) => r.pod_id),
  };
}
