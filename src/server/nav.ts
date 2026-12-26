import 'server-only';
import { can, canInspectPods, canManageCore, hasRole, isOps, isPlatformAdmin, type Actor } from './authz';
import { canInvite, canViewPeople } from './domain/organization';

export type NavIcon =
  | 'home' | 'pods' | 'calendar' | 'assignments' | 'lessons' | 'practice' | 'duels' | 'leaderboard' | 'progress'
  | 'community' | 'qa' | 'mentor' | 'ops' | 'org' | 'support' | 'admin' | 'help' | 'settings' | 'prepare' | 'tickets'
  | 'tasks' | 'departments' | 'people' | 'programs' | 'announcements' | 'invite' | 'search';
export interface NavItem { href: string; label: string; icon: NavIcon }
export interface NavGroup { label: string; items: NavItem[] }

const isStaff = (a: Actor) => a.departments.length > 0 || a.orgRoles.length > 0;

/** Navigation shows only what the person's real assignments allow; every page re-checks on the server. */
export function buildNav(a: Actor): NavGroup[] {
  const groups: NavGroup[] = [];
  const staff = isStaff(a);
  const learner = a.memberPodIds.length > 0 || (!staff && !a.mentorPodIds.length);

  groups.push({
    label: 'Главное',
    items: [
      { href: '/app', label: 'Обзор', icon: 'home' },
      { href: '/app/programs', label: 'Программы', icon: 'programs' },
      { href: '/app/calendar', label: 'Мероприятия', icon: 'calendar' },
      { href: '/app/announcements', label: 'Объявления', icon: 'announcements' },
    ],
  });

  if (staff) {
    groups.push({
      label: 'Работа',
      items: [
        { href: '/app/tasks', label: 'Мои задачи', icon: 'tasks' },
        { href: '/app/departments', label: 'Департаменты', icon: 'departments' },
      ],
    });
  }

  const leadership: NavItem[] = [];
  if (can(a, 'org.overview') || can(a, 'departments.view_all')) leadership.push({ href: '/app/org', label: 'Организация', icon: 'org' });
  if (can(a, 'org.tasks.cross_department')) leadership.push({ href: '/app/org/tasks', label: 'Задачи между отделами', icon: 'tasks' });
  if (canViewPeople(a)) leadership.push({ href: '/app/org/people', label: 'Люди и роли', icon: 'people' });
  if (canInvite(a)) leadership.push({ href: '/app/org/invitations', label: 'Приглашения', icon: 'invite' });
  if (can(a, 'content.announcements.publish')) leadership.push({ href: '/app/org/announcements', label: 'Публикации', icon: 'announcements' });
  if (leadership.length) groups.push({ label: 'Управление', items: leadership });

  if (learner) {
    groups.push({
      label: 'Учёба',
      items: [
        { href: '/app/prepare', label: 'Учебный обзор', icon: 'prepare' },
        { href: '/app/pods', label: 'Мои Pod', icon: 'pods' },
        { href: '/app/assignments', label: 'Задания', icon: 'assignments' },
        { href: '/app/lessons', label: 'Уроки', icon: 'lessons' },
        { href: '/app/practice', label: 'Практика', icon: 'practice' },
        { href: '/app/progress', label: 'Прогресс', icon: 'progress' },
        { href: '/app/community', label: 'Сообщество', icon: 'community' },
        { href: '/app/qa', label: 'Вопросы и ответы', icon: 'qa' },
      ],
    });
  }

  if (a.mentorPodIds.length) groups.push({ label: 'Менторство', items: [{ href: '/app/mentor', label: 'Мои группы', icon: 'mentor' }] });

  if (canInspectPods(a)) {
    const items: NavItem[] = [
      { href: '/app/ops', label: 'Обзор Study Pods', icon: 'ops' },
      { href: '/app/ops/pods', label: 'Pod и составы', icon: 'pods' },
      { href: '/app/ops/people', label: 'Участники', icon: 'people' },
      { href: '/app/ops/reports', label: 'Отчёты менторов', icon: 'assignments' },
    ];
    if (can(a, 'ops.feedback.read')) items.push({ href: '/app/ops/feedback', label: 'Отзывы', icon: 'qa' });
    if (isOps(a)) items.push(
      { href: '/app/ops/banks', label: 'Банки вопросов', icon: 'practice' },
      { href: '/app/ops/schedule', label: 'Вопрос дня', icon: 'calendar' },
    );
    if (can(a, 'support.queue.operations') || can(a, 'support.queue.technical')) items.push({ href: '/app/support', label: 'Обращения', icon: 'tickets' });
    groups.push({ label: 'Study Pods', items });
  }

  if (isPlatformAdmin(a) || can(a, 'admin.audit.read')) {
    groups.push({ label: 'Платформа', items: [{ href: '/app/admin', label: 'Администрирование', icon: 'admin' }] });
  }
  return groups;
}

export const FOOTER_NAV: NavItem[] = [
  { href: '/app/help', label: 'Помощь', icon: 'help' },
  { href: '/app/settings', label: 'Настройки', icon: 'settings' },
];

/** Four destinations for the bottom bar on phones, chosen by what the person does most. */
export function mobileNav(a: Actor): NavItem[] {
  if (hasRole(a, 'ceo') || hasRole(a, 'chief_of_staff')) return [
    { href: '/app', label: 'Обзор', icon: 'home' },
    { href: '/app/org', label: 'Организация', icon: 'org' },
    { href: '/app/tasks', label: 'Задачи', icon: 'tasks' },
    { href: '/app/calendar', label: 'События', icon: 'calendar' },
  ];
  if (isStaff(a)) {
    const own = a.departments[0];
    return [
      { href: '/app', label: 'Обзор', icon: 'home' },
      own ? { href: `/app/departments/${own.slug}`, label: 'Отдел', icon: 'departments' } : { href: '/app/departments', label: 'Отделы', icon: 'departments' },
      { href: '/app/tasks', label: 'Задачи', icon: 'tasks' },
      { href: '/app/calendar', label: 'События', icon: 'calendar' },
    ];
  }
  if (a.mentorPodIds.length) return [
    { href: '/app', label: 'Обзор', icon: 'home' },
    { href: '/app/mentor', label: 'Группы', icon: 'mentor' },
    { href: '/app/calendar', label: 'События', icon: 'calendar' },
    { href: '/app/programs', label: 'Программы', icon: 'programs' },
  ];
  return [
    { href: '/app', label: 'Обзор', icon: 'home' },
    { href: '/app/programs', label: 'Программы', icon: 'programs' },
    { href: '/app/calendar', label: 'События', icon: 'calendar' },
    { href: '/app/prepare', label: 'Учёба', icon: 'prepare' },
  ];
}

/** Organisation sub-sections the person may open (each page re-checks on the server). */
export function orgShow(a: Actor) {
  return {
    tasks: can(a, 'org.tasks.cross_department'),
    people: canViewPeople(a),
    invitations: canInvite(a),
    announcements: can(a, 'content.announcements.publish'),
    events: can(a, 'events.general.manage'),
    core: canManageCore(a),
  };
}
export const canOpenOrg = (a: Actor) => can(a, 'org.overview') || can(a, 'departments.view_all');
