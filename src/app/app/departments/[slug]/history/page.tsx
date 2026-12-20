import { History } from 'lucide-react';
import { departmentHistory } from '@/server/domain/departments';
import { Avatar, EmptyState } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { loadDepartment } from '../data';

const ACTIONS: Record<string, (m: Record<string, unknown>) => string> = {
  'department.member.set': (m) => `добавил(а) в команду ${m.name ?? 'сотрудника'}${m.role === 'head' ? ' как Head' : ''}`,
  'department.member.remove': (m) => `вывел(а) из команды ${m.name ?? 'сотрудника'}`,
  'task.create': (m) => `создал(а) задачу «${m.title}»`,
  'task.update': (m) => `изменил(а) задачу «${m.title}»`,
  'task.status': (m) => `перевёл(а) задачу «${m.title}» в статус «${STATUS[String(m.to)] ?? m.to}»`,
  'task.delete': (m) => `удалил(а) задачу «${m.title}»`,
  'project.create': (m) => `создал(а) проект «${m.title}»`,
  'project.status': (m) => `изменил(а) статус проекта «${m.title}»`,
  'project.delete': (m) => `удалил(а) проект «${m.title}»`,
  'announcement.publish': (m) => `опубликовал(а) объявление «${m.title}»`,
  'announcement.delete': (m) => `удалил(а) объявление «${m.title}»`,
  'resource.add': (m) => `добавил(а) ресурс «${m.title}»`,
  'resource.delete': (m) => `удалил(а) ресурс «${m.title}»`,
  'event.create': (m) => `создал(а) мероприятие «${m.title}»`,
  'event.cancel': (m) => `отменил(а) мероприятие «${m.title}»`,
};
const STATUS: Record<string, string> = { todo: 'К выполнению', in_progress: 'В работе', review: 'На проверке', blocked: 'Есть проблема', done: 'Готово' };

export default async function DepartmentHistoryPage({ params }: PageProps<'/app/departments/[slug]/history'>) {
  const { slug } = await params;
  const { actor, db } = await loadDepartment(slug);
  const log = await departmentHistory(db, actor, slug);
  if (!log.length) return <EmptyState icon={History} title="Изменений пока нет" text="Здесь фиксируются изменения команды, задач, проектов и публикаций." />;
  return (
    <ol className="card row-list overflow-hidden">
      {log.map((l) => {
        const meta = (l.metadata ?? {}) as Record<string, unknown>;
        const text = ACTIONS[l.action]?.(meta) ?? l.action;
        return (
          <li key={l.id} className="flex items-start gap-3 px-4 py-3">
            <Avatar name={l.actor ?? 'Система'} url={l.actor_avatar} size={30} />
            <p className="min-w-0 flex-1 text-sm text-muted"><span className="font-semibold text-ink">{l.actor ?? 'Система'}</span> {text}</p>
            <time dateTime={new Date(l.created_at).toISOString()} className="shrink-0 text-xs text-subtle">{formatDateTime(l.created_at)}</time>
          </li>
        );
      })}
    </ol>
  );
}
