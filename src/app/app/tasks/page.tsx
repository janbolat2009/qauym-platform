import type { Metadata } from 'next';
import Link from 'next/link';
import clsx from 'clsx';
import { ListChecks } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { myTasks, TASK_STATUS } from '@/server/domain/departments';
import { EmptyState, PageHeader, Status } from '@/components/ui';
import { formatDate, kzDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Мои задачи' };

export default async function MyTasksPage() {
  const { actor, db } = await pageCtx();
  const tasks = await myTasks(db, actor, 200);
  const today = kzDayKey();
  return (
    <div>
      <PageHeader title="Мои задачи" description="Всё, что назначено на вас во всех департаментах. Выполненные скрыты." />
      {tasks.length ? (
        <ul className="card row-list overflow-hidden">
          {tasks.map((t) => {
            const due = t.due_date ? String(t.due_date).slice(0, 10) : null;
            return (
              <li key={t.id}>
                <Link href={`/app/tasks/${t.id}`} className="row-link">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{t.title}</span>
                    <span className="text-sm text-subtle">{t.dept_name ?? 'Между отделами'}</span>
                  </span>
                  <Status value={t.status} label={TASK_STATUS[t.status as 'todo']} />
                  <span className={clsx('tabular hidden w-24 text-right text-sm sm:block', due && due < today ? 'font-semibold text-danger' : 'text-muted')}>{due ? formatDate(due) : 'без срока'}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={ListChecks} title="Открытых задач нет" text="Когда вам назначат задачу, она появится здесь, а вы получите уведомление." />
      )}
    </div>
  );
}
