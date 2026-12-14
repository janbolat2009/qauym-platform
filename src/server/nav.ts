import 'server-only';
import { can, isOps, platformRole, type Actor } from './authz';

export type NavIcon =
  | 'home' | 'pods' | 'calendar' | 'assignments' | 'lessons' | 'practice' | 'duels' | 'leaderboard' | 'progress'
  | 'community' | 'qa' | 'mentor' | 'ops' | 'org' | 'support' | 'admin' | 'help' | 'settings' | 'prepare' | 'tickets';
export interface NavItem { href: string; label: string; icon: NavIcon }
export interface NavGroup { label: string; items: NavItem[] }

/** Navigation shows only what the actor's real assignments allow; pages re-check on the server. */
export function buildNav(a: Actor): NavGroup[] {
  const groups: NavGroup[] = [
    {
      label: 'Учёба',
      items: [
        { href: '/app', label: 'Обзор', icon: 'home' },
        { href: '/app/pods', label: 'Мои Pod', icon: 'pods' },
        { href: '/app/calendar', label: 'Календарь', icon: 'calendar' },
        { href: '/app/assignments', label: 'Задания', icon: 'assignments' },
        { href: '/app/lessons', label: 'Уроки', icon: 'lessons' },
        { href: '/app/practice', label: 'Практика', icon: 'practice' },
        { href: '/app/progress', label: 'Прогресс', icon: 'progress' },
      ],
    },
    {
      label: 'Общение',
      items: [
        { href: '/app/community', label: 'Сообщество', icon: 'community' },
        { href: '/app/qa', label: 'Вопросы и ответы', icon: 'qa' },
      ],
    },
  ];
  const role = platformRole(a);
  const staff = role === 'admin' || role === 'support_agent';
  if ((staff || role === 'mentor') && !a.memberPodIds.length) groups.splice(0, groups.length);
  if ((staff || role === 'mentor') && a.memberPodIds.length) groups[0].items[0].href = '/app?view=member';
  if (staff) {
    const items: NavItem[] = [
      { href: '/app/ops', label: 'Обзор', icon: 'home' },
      { href: '/app/ops/pods', label: 'Pod и составы', icon: 'pods' },
      { href: '/app/ops/people', label: 'Участники', icon: 'pods' },
      { href: '/app/ops/reports', label: 'Отчёты', icon: 'assignments' },
      { href: '/app/ops/feedback', label: 'Отзывы', icon: 'qa' },
      { href: '/app/support', label: 'Поддержка', icon: 'tickets' },
    ];
    if (isOps(a)) items.push(
      { href: '/app/mentor', label: 'Кабинеты Pod', icon: 'mentor' },
      { href: '/app/ops/banks', label: 'Банки вопросов', icon: 'practice' },
      { href: '/app/ops/schedule', label: 'Вопрос дня', icon: 'calendar' },
      { href: '/app/org/roles', label: 'Роли и доступы', icon: 'admin' },
      { href: '/app/admin', label: 'Администрирование', icon: 'admin' },
    );
    groups.unshift({ label: role === 'admin' ? 'Admin' : 'Support Agent', items });
  }
  if (a.mentorPodIds.length && !isOps(a)) groups.unshift({ label: 'Mentor', items: [{ href: '/app/mentor', label: 'Мои группы', icon: 'mentor' }] });
  return groups;
}

export const FOOTER_NAV: NavItem[] = [
  { href: '/app/help', label: 'Помощь и поддержка', icon: 'help' },
  { href: '/app/settings', label: 'Настройки', icon: 'settings' },
];

export const MOBILE_NAV: NavItem[] = [
  { href: '/app', label: 'Главная', icon: 'home' },
  { href: '/app/calendar', label: 'Календарь', icon: 'calendar' },
  { href: '/app/prepare', label: 'Подготовка', icon: 'prepare' },
  { href: '/app/community', label: 'Сообщество', icon: 'community' },
];

/** Which organisation sub-sections the actor may open (pages re-check). */
export function orgShow(a: Actor) {
  return {
    tasks: can(a, 'org.overview'),
    announcements: can(a, 'content.announcements.publish'),
    events: can(a, 'events.general.manage'),
    roles: can(a, 'org.roles.assign') || can(a, 'org.roles.assign_technical'),
  };
}
export const canOpenOrg = (a: Actor) => Object.values(orgShow(a)).some(Boolean) || can(a, 'content.lessons.publish_all');

export function mobileNav(a: Actor): NavItem[] {
  const role = platformRole(a);
  if (role === 'admin' || role === 'support_agent') return [
    { href: '/app/ops', label: 'Обзор', icon: 'home' },
    { href: '/app/ops/pods', label: 'Pod', icon: 'pods' },
    { href: '/app/support', label: 'Поддержка', icon: 'tickets' },
    { href: '/app/ops/reports', label: 'Отчёты', icon: 'assignments' },
  ];
  if (role === 'mentor') return [
    { href: '/app/mentor', label: 'Мои группы', icon: 'mentor' },
    ...(a.memberPodIds.length ? [{ href: '/app?view=member', label: 'Учёба', icon: 'home' as const }] : []),
    { href: '/app/settings', label: 'Настройки', icon: 'settings' },
  ];
  return MOBILE_NAV;
}
