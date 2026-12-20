import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageCtx, isUuid, orNotFound } from '@/server/page';
import { getTask, TASK_PRIORITY, TASK_STATUS } from '@/server/domain/departments';
import { commentTaskAction, deleteTaskAction, taskStatusAction, updateTaskAction } from '@/app/actions/departments';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Dialog } from '@/components/client';
import { Avatar, KeyValue, PageHeader, Status, TextArea } from '@/components/ui';
import { TaskFields } from '@/components/task-fields';
import { formatDateTime, formatDayKey, kzDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Задача' };

export default async function TaskPage({ params }: PageProps<'/app/tasks/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { task: t, comments, canManage, canUpdateStatus, members } = await orNotFound(getTask(db, actor, id));
  const due = t.due_date ? String(t.due_date).slice(0, 10) : null;
  const late = due && due < kzDayKey() && t.status !== 'done';
  const back = t.dept_slug ? { href: `/app/departments/${t.dept_slug}/tasks`, label: t.dept_name } : { href: '/app/org/tasks', label: 'Задачи между отделами' };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t.title} back={back}
        eyebrow={<Status value={t.status} label={TASK_STATUS[t.status as 'todo']} />}
        actions={canManage ? (
          <>
            <Dialog title="Изменить задачу" wide triggerClassName="btn btn-secondary" trigger="Изменить">
              <ActionForm action={updateTaskAction.bind(null, id)} className="grid gap-4" closeOnSuccess>
                <TaskFields members={members} values={{ title: t.title, description: t.description, assigneeId: t.assignee_id, dueDate: due, priority: t.priority }} />
                <SubmitButton pendingLabel="Сохраняем">Сохранить изменения</SubmitButton>
              </ActionForm>
            </Dialog>
            <ActionForm action={deleteTaskAction.bind(null, id, back.href)}>
              <ConfirmSubmit className="btn btn-danger" confirmLabel="Удалить задачу">Удалить</ConfirmSubmit>
            </ActionForm>
          </>
        ) : undefined} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid content-start gap-6">
          <section aria-labelledby="desc" className="card card-pad">
            <h2 id="desc" className="text-h3">Описание</h2>
            <p className="prose-plain mt-2 text-[0.95rem] text-muted">{t.description || 'Описание не добавлено.'}</p>
          </section>
          <section aria-labelledby="comments" className="card card-pad">
            <h2 id="comments" className="text-h3">Обсуждение{comments.length ? ` (${comments.length})` : ''}</h2>
            {comments.length ? (
              <ul className="mt-4 grid gap-5">
                {comments.map((c) => (
                  <li key={c.id} className="flex gap-3">
                    <Avatar name={c.display_name} url={c.avatar_url} size={32} />
                    <div className="min-w-0">
                      <p className="text-sm"><span className="font-semibold text-ink">{c.display_name}</span> <span className="text-xs text-subtle">{formatDateTime(c.created_at)}</span></p>
                      <p className="prose-plain mt-0.5 text-sm text-muted">{c.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">Комментариев пока нет. Уточнения и результаты пишите здесь: исполнитель и автор получат уведомление.</p>}
            <ActionForm action={commentTaskAction.bind(null, id)} resetOnSuccess className="mt-5 grid gap-3 border-t border-line pt-5">
              <TextArea label="Комментарий" name="body" rows={3} required maxLength={2000} />
              <SubmitButton className="btn btn-secondary justify-self-start" pendingLabel="Отправляем">Отправить</SubmitButton>
            </ActionForm>
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section aria-labelledby="meta" className="card card-pad">
            <h2 id="meta" className="sr-only">Детали задачи</h2>
            <KeyValue items={[
              ['Департамент', t.dept_name ?? 'Между отделами'],
              ['Исполнитель', t.assignee ? <span className="flex items-center gap-2"><Avatar name={t.assignee} url={t.assignee_avatar} size={22} />{t.assignee}</span> : 'Не назначен'],
              ['Приоритет', TASK_PRIORITY[t.priority as 'normal'] ?? t.priority],
              ['Срок', due ? <span className={late ? 'font-semibold text-danger' : undefined}>{formatDayKey(due)}{late ? ', просрочено' : ''}</span> : 'Без срока'],
              ['Проект', t.project_title ?? 'Без проекта'],
              ['Создал(а)', `${t.creator ?? 'Система'}, ${formatDateTime(t.created_at)}`],
            ]} />
          </section>
          {canUpdateStatus ? (
            <section aria-labelledby="st" className="card card-pad">
              <h2 id="st" className="text-h3">Статус</h2>
              <ActionForm action={taskStatusAction.bind(null, id)} className="mt-3">
                <div className="grid gap-2" role="group" aria-labelledby="st">
                  {Object.entries(TASK_STATUS).map(([v, l]) => (
                    <SubmitButton key={v} name="status" value={v} disabled={t.status === v}
                      className={t.status === v ? 'btn btn-primary btn-sm justify-start !opacity-100' : 'btn btn-secondary btn-sm justify-start'}>{l}</SubmitButton>
                  ))}
                </div>
              </ActionForm>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
