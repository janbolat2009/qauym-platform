import Link from 'next/link';
import clsx from 'clsx';
import { ListChecks, Plus } from 'lucide-react';
import { departmentProjects, departmentTasks, departmentTeam, TASK_PRIORITY, TASK_STATUS } from '@/server/domain/departments';
import { createTaskAction } from '@/app/actions/departments';
import { Avatar, EmptyState, Status } from '@/components/ui';
import { Dialog } from '@/components/client';
import { ActionForm, SubmitButton } from '@/components/forms';
import { TaskFields } from '@/components/task-fields';
import { formatDate, kzDayKey } from '@/lib/time';
import { loadDepartment } from '../data';

export default async function TasksPage({ params, searchParams }: PageProps<'/app/departments/[slug]/tasks'>) {
  const { slug } = await params;
  const sp = await searchParams;
  const status = typeof sp.status === 'string' && sp.status in TASK_STATUS ? sp.status : undefined;
  const mine = sp.mine === '1';
  const { actor, db, ov } = await loadDepartment(slug);
  const [tasks, team, projects] = await Promise.all([
    departmentTasks(db, actor, slug, { status, mine }),
    ov.canManageTasks ? departmentTeam(db, actor, slug) : Promise.resolve([]),
    ov.canManageTasks ? departmentProjects(db, actor, slug) : Promise.resolve([]),
  ]);
  const base = `/app/departments/${slug}/tasks`;
  const href = (next: { status?: string; mine?: boolean }) => {
    const p = new URLSearchParams();
    if (next.status) p.set('status', next.status);
    if (next.mine) p.set('mine', '1');
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const today = kzDayKey();

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Фильтр задач" className="flex flex-wrap gap-2">
          <Link href={href({ mine })} className="chip" aria-current={!status ? 'true' : undefined}>Все</Link>
          {Object.entries(TASK_STATUS).map(([value, label]) => (
            <Link key={value} href={href({ status: value, mine })} className="chip" aria-current={status === value ? 'true' : undefined}>{label}</Link>
          ))}
          {ov.myRole ? <Link href={href({ status, mine: !mine })} className="chip" aria-pressed={mine}>Только мои</Link> : null}
        </nav>
        {ov.canManageTasks ? (
          <Dialog title="Новая задача" wide trigger={<><Plus className="size-4" aria-hidden /> Новая задача</>}>
            <ActionForm action={createTaskAction.bind(null, slug)} className="grid gap-4" closeOnSuccess resetOnSuccess>
              <TaskFields members={team.map((m) => ({ id: m.user_id, display_name: m.display_name }))} projects={projects.filter((p) => p.status !== 'done' && p.status !== 'cancelled')} />
              <SubmitButton pendingLabel="Создаём">Создать задачу</SubmitButton>
            </ActionForm>
          </Dialog>
        ) : null}
      </div>

      {tasks.length ? (
        <div className="card overflow-x-auto">
          <table className="table min-w-[640px]">
            <thead>
              <tr><th scope="col">Задача</th><th scope="col">Статус</th><th scope="col">Исполнитель</th><th scope="col">Срок</th></tr>
            </thead>
            <tbody>
              {tasks.map((t) => {
                const due = t.due_date ? String(t.due_date).slice(0, 10) : null;
                const late = due && due < today && t.status !== 'done';
                return (
                  <tr key={t.id}>
                    <td className="max-w-[360px]">
                      <Link href={`/app/tasks/${t.id}`} className={clsx('font-semibold hover:underline', t.status === 'done' ? 'text-subtle line-through decoration-1' : 'text-ink')}>{t.title}</Link>
                      <p className="text-xs text-subtle">
                        {t.priority !== 'normal' ? <span className={t.priority === 'urgent' || t.priority === 'high' ? 'font-semibold text-danger' : ''}>{TASK_PRIORITY[t.priority as 'low']}</span> : null}
                        {t.priority !== 'normal' && t.project_title ? ', ' : null}
                        {t.project_title ?? null}
                      </p>
                    </td>
                    <td><Status value={t.status} label={TASK_STATUS[t.status as 'todo'] ?? t.status} /></td>
                    <td>{t.assignee ? <span className="flex items-center gap-2"><Avatar name={t.assignee} url={t.assignee_avatar} size={24} /> <span className="truncate">{t.assignee}</span></span> : <span className="text-subtle">Не назначен</span>}</td>
                    <td className={clsx('tabular whitespace-nowrap', late ? 'font-semibold text-danger' : 'text-muted')}>{due ? formatDate(due) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={ListChecks} title={status || mine ? 'По этому фильтру задач нет' : 'Задач пока нет'}
          text={ov.canManageTasks && !status && !mine ? 'Создайте первую задачу и назначьте исполнителя из команды.' : undefined} />
      )}
    </div>
  );
}
