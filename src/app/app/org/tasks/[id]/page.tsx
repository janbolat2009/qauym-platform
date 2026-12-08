import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageCtx, isUuid, orNotFound } from '@/server/page';
import { getTask, TASK_STATUS } from '@/server/domain/org';
import { taskCommentAction, taskStatusAction } from '@/app/actions/staff';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Avatar, Badge, Card, KeyValue, PageHeader, TextArea } from '@/components/ui';
import { formatDateTime, formatDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Задача' };
export const dynamic = 'force-dynamic';

export default async function TaskPage({ params }: PageProps<'/app/org/tasks/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { task: t, comments, canEdit } = await orNotFound(getTask(db, actor, id));
  return (
    <>
      <PageHeader title={t.title} eyebrow={<Badge tone={t.status === 'done' ? 'success' : t.status === 'blocked' ? 'danger' : 'neutral'}>{TASK_STATUS[t.status]}</Badge>}
        back={t.dept_slug ? { href: `/app/org/departments/${t.dept_slug}`, label: t.dept_name } : { href: '/app/org/tasks', label: 'Задачи' }} />
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="desc">
            <h2 id="desc" className="text-lg">Описание</h2>
            <p className="prose-plain mt-2 whitespace-pre-line text-sm">{t.description || 'Без описания.'}</p>
          </Card>
          <Card as="section" aria-labelledby="comments">
            <h2 id="comments" className="text-lg">Комментарии ({comments.length})</h2>
            <ul className="mt-3 grid gap-4">
              {comments.map((c) => (
                <li key={c.id} className="flex gap-3">
                  <Avatar name={c.display_name} size={32} />
                  <div className="min-w-0"><p className="text-sm"><span className="font-semibold">{c.display_name}</span> <span className="text-xs text-subtle">{formatDateTime(c.created_at)}</span></p><p className="prose-plain mt-0.5 whitespace-pre-line text-sm">{c.body}</p></div>
                </li>
              ))}
            </ul>
            <ActionForm action={taskCommentAction.bind(null, id)} resetOnSuccess className="mt-4 grid gap-3">
              <TextArea label="Комментарий" name="body" rows={3} required maxLength={2000} />
              <SubmitButton className="btn btn-secondary justify-self-start">Отправить</SubmitButton>
            </ActionForm>
          </Card>
        </div>
        <Card as="section" aria-labelledby="meta" className="self-start">
          <h2 id="meta" className="sr-only">Детали</h2>
          <KeyValue items={[
            ['Отдел', t.dept_name ?? 'Межотдельная'], ['Исполнитель', t.assignee ?? 'не назначен'], ['Срок', t.due_date ? formatDayKey(t.due_date) : '—'],
            ['Создал(а)', `${t.creator ?? '—'}, ${formatDateTime(t.created_at)}`],
          ]} />
          {canEdit ? (
            <ActionForm action={taskStatusAction.bind(null, id)} className="mt-5 grid gap-2 border-t border-line pt-4">
              <p className="text-sm font-semibold">Изменить статус</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(TASK_STATUS).map(([v, l]) => (
                  <SubmitButton key={v} name="status" value={v} disabled={t.status === v} className={t.status === v ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}>{l}</SubmitButton>
                ))}
              </div>
            </ActionForm>
          ) : null}
        </Card>
      </div>
    </>
  );
}
