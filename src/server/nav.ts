import 'server-only';
import { can, isOps, type Actor } from './authz';
import { isSupportStaff } from './domain/support';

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
  if (a.mentorPodIds.length) groups.splice(0, groups.length);
  const work: NavItem[] = [];
  if (a.mentorPodIds.length || isOps(a)) work.push({ href: '/app/mentor', label: 'Кабинет ментора', icon: 'mentor' });
  if(a.mentorPodIds.length&&a.memberPodIds.length) work.push({href:'/app?view=member',label:'Личный кабинет участника',icon:'home'});
  if (isOps(a)) work.push({ href: '/app/ops', label: 'Operations', icon: 'ops' });
  if (canOpenOrg(a))
    work.push({ href: '/app/org', label: 'Организация', icon: 'org' });
  if (isSupportStaff(a)) work.push({ href: '/app/support', label: 'Очередь поддержки', icon: 'tickets' });
  if (can(a, 'admin.audit.read') || can(a, 'admin.integrations')) work.push({ href: '/app/admin', label: 'Администрирование', icon: 'admin' });
  if (work.length) groups.push({ label: 'Рабочее пространство', items: work });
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
    tasks: can(a, 'org.overview') || a.departments.length > 0,
    announcements: can(a, 'content.announcements.publish'),
    events: can(a, 'events.general.manage'),
    roles: can(a, 'org.roles.assign') || can(a, 'org.roles.assign_technical'),
  };
}
export const canOpenOrg = (a: Actor) => Object.values(orgShow(a)).some(Boolean) || can(a, 'content.lessons.publish_all');
