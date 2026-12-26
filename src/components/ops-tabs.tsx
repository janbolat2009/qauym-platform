import { LinkTabs } from './client';

const OPS = [
  ['overview', 'Обзор', '/app/ops'],
  ['pods', 'Pod и составы', '/app/ops/pods'],
  ['people', 'Участники', '/app/ops/people'],
  ['reports', 'Отчёты', '/app/ops/reports'],
  ['feedback', 'Отзывы', '/app/ops/feedback'],
  ['banks', 'Банки вопросов', '/app/ops/banks'],
  ['schedule', 'Вопрос дня', '/app/ops/schedule'],
  ['ratings', 'Рейтинги', '/app/ops/ratings'],
  ['lessons', 'Уроки', '/app/ops/lessons'],
] as const;

export function OpsTabs({ limited = false }: { limited?: boolean }) {
  return <LinkTabs layoutId="ops-tab" tabs={OPS.filter(([v]) => !limited || ['overview','pods','people','reports','feedback'].includes(v)).map(([value, label, href]) => ({ value, label, href }))} />;
}

const ORG = [
  ['overview', 'Обзор', '/app/org'],
  ['tasks', 'Задачи между отделами', '/app/org/tasks'],
  ['people', 'Люди и роли', '/app/org/people'],
  ['invitations', 'Приглашения', '/app/org/invitations'],
  ['announcements', 'Публикации', '/app/org/announcements'],
  ['events', 'Общие мероприятия', '/app/org/events'],
  ['core', 'Core team', '/app/org/core'],
] as const;

export function OrgTabs({ show }: { show: Record<string, boolean> }) {
  return <LinkTabs layoutId="org-tab" tabs={ORG.filter(([v]) => v === 'overview' || show[v]).map(([value, label, href]) => ({ value, label, href }))} />;
}
