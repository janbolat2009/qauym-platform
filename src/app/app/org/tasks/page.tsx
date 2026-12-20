import type { Metadata } from 'next';
import Link from 'next/link';
import clsx from 'clsx';
import { ListChecks, Plus } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { can } from '@/server/authz';
import { orgShow } from '@/server/nav';
import { crossDepartmentTasks } from '@/server/domain/organization';
import { TASK_STATUS } from '@/server/domain/departments';
import { crossTaskAction } from '@/app/actions/org';
import { OrgTabs } from '@/components/ops-tabs';
import { Dialog } from '@/components/client';
import { ActionForm, SubmitButton } from '@/components/forms';
import { TaskFields } from '@/components/task-fields';
import { EmptyState, PageHeader, Status } from '@/components/ui';
import { formatDate, kzDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Задачи между отделами' };

export default async function CrossTasksPage() {
  const { actor, db } = await staffCtx((a) => can(a, 'org.tasks.cross_department'));
  const [tasks, staff] = await Promise.all([
    crossDepartmentTasks(db, actor),
    // anyone who works in the organisation can be an assignee
    db.query<{ id: string; display_name: string }>(
      `select distinct p.id, p.display_name from profiles p
        where not p.is_demo and (exists (select 1 from department_memberships m where m.user_id = p.id and m.ended_at is null)
           or exists (select 1 from organization_role_assignments r where r.user_id = p.id and r.revoked_at is null))
        order by p.display_name`),
  ]);
  const today = kzDayKey();
  return (
    <div>
      <PageHeader title="Задачи между отделами" description="Работа, которая не принадлежит одному департаменту. Её ведёт Chief of Staff или CEO."
        actions={(
          <Dialog title="Новая задача" wide trigger={<><Plus className="size-4" aria-hidden /> Новая задача</>}>
            <ActionForm action={crossTaskAction} className="grid gap-4">
              <TaskFields members={staff} />
              <SubmitButton pendingLabel="Создаём">Создать задачу</SubmitButton>
            </ActionForm>
          </Dialog>
        )} />
      <OrgTabs show={orgShow(actor)} />
      {tasks.length ? (
        <ul className="card row-list overflow-hidden">
          {tasks.map((t) => {
            const due = t.due_date ? String(t.due_date).slice(0, 10) : null;
            return (
              <li key={t.id}>
                <Link href={`/app/tasks/${t.id}`} className="row-link">
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block truncate font-semibold', t.status === 'done' ? 'text-subtle line-through decoration-1' : 'text-ink')}>{t.title}</span>
                    <span className="text-sm text-subtle">{t.assignee ?? 'Без исполнителя'}</span>
                  </span>
                  <Status value={t.status} label={TASK_STATUS[t.status as 'todo']} />
                  <span className={clsx('tabular hidden w-24 text-right text-sm sm:block', due && due < today && t.status !== 'done' ? 'font-semibold text-danger' : 'text-muted')}>{due ? formatDate(due) : 'без срока'}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={ListChecks} title="Задач между отделами нет" text="Создайте задачу, если работа касается нескольких департаментов сразу." />
      )}
    </div>
  );
}
