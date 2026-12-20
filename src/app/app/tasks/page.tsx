import type { Metadata } from 'next';
import Link from 'next/link';
import clsx from 'clsx';
import { ListChecks, Plus } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { canCreatePersonalTask, myTasks, TASK_STATUS } from '@/server/domain/departments';
import { createPersonalTaskAction } from '@/app/actions/departments';
import { Dialog } from '@/components/client';
import { ActionForm, SubmitButton } from '@/components/forms';
import { TaskFields } from '@/components/task-fields';
import { EmptyState, PageHeader, Status } from '@/components/ui';
import { formatDate, kzDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Мои задачи' };

export default async function MyTasksPage() {
  const { actor, db } = await pageCtx();
  const tasks = await myTasks(db, actor, 200);
  const today = kzDayKey();
  return (
    <div>
      <PageHeader title="Мои задачи" description="Всё, что назначено на вас во всех департаментах. Выполненные скрыты."
        actions={canCreatePersonalTask(actor) ? (
          <Dialog title="Новая задача для себя" wide trigger={<><Plus className="size-4" aria-hidden /> Новая задача</>}>
            <ActionForm action={createPersonalTaskAction} className="grid gap-4" closeOnSuccess resetOnSuccess>
              <TaskFields members={[]} personal />
              <SubmitButton pendingLabel="Добавляем">Добавить задачу</SubmitButton>
            </ActionForm>
          </Dialog>
        ) : undefined} />
      {tasks.length ? (
        <ul className="card row-list overflow-hidden">
          {tasks.map((t) => {
            const due = t.due_date ? String(t.due_date).slice(0, 10) : null;
            return (
              <li key={t.id}>
                <Link href={`/app/tasks/${t.id}`} className="row-link">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{t.title}</span>
                    <span className="text-sm text-subtle">{t.dept_name ?? (t.created_by === actor.id ? 'Личная задача' : 'Между отделами')}</span>
                  </span>
                  <Status value={t.status} label={TASK_STATUS[t.status as 'todo']} />
                  <span className={clsx('tabular hidden w-24 text-right text-sm sm:block', due && due < today ? 'font-semibold text-danger' : 'text-muted')}>{due ? formatDate(due) : 'без срока'}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={ListChecks} title="Открытых задач нет" text={canCreatePersonalTask(actor) ? 'Добавьте задачу для себя кнопкой «Новая задача» или дождитесь, пока вам назначат.' : 'Когда вам назначат задачу, она появится здесь, а вы получите уведомление.'} />
      )}
    </div>
  );
}
