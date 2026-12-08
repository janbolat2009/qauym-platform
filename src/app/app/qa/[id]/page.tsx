import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import clsx from 'clsx';
import { CheckCircle2 } from 'lucide-react';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { getThread } from '@/server/domain/community';
import { acceptAnswerAction, answerThreadAction, editQaAction, hideQaAction } from '@/app/actions/study';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Dialog } from '@/components/client';
import { Avatar, Badge, Card, PageHeader, TextArea } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Вопрос' };
export const dynamic = 'force-dynamic';

export default async function ThreadPage({ params }: PageProps<'/app/qa/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { thread: t, answers, canAccept, moderator } = await orNotFound(getThread(db, actor, id));
  const path = `/app/qa/${id}`;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={{ href: '/app/qa', label: 'Вопросы и ответы' }} eyebrow={t.exam === 'GENERAL' ? 'Общее' : `${t.exam}${t.topic ? ` · ${t.topic}` : ''}`} title={t.title}
        actions={t.status === 'solved' ? <Badge tone="success" icon={CheckCircle2}>Решено</Badge> : null} />
      <Card as="article">
        <div className="flex items-center gap-3 text-sm"><Avatar name={t.author_name} size={32} /><span className="font-semibold">{t.author_name}</span><span className="text-subtle">{formatDateTime(t.created_at)}{t.edited_at ? ' · изменено' : ''}</span></div>
        <div className="prose-plain mt-4 text-[0.97rem] leading-relaxed">{t.body}</div>
        <div className="mt-4 flex flex-wrap gap-2">
          {t.author_id === actor.id ? (
            <Dialog trigger="Редактировать" triggerClassName="btn btn-ghost btn-sm" title="Редактировать вопрос">
              <ActionForm action={editQaAction.bind(null, 'thread', t.id, path)} closeOnSuccess className="grid gap-3"><TextArea label="Текст" name="body" defaultValue={t.body} rows={8} required /><SubmitButton>Сохранить</SubmitButton></ActionForm>
            </Dialog>
          ) : null}
          {moderator ? <ActionForm action={hideQaAction.bind(null, 'thread', t.id, '/app/qa')}><ConfirmSubmit confirmLabel="Скрыть вопрос">Скрыть</ConfirmSubmit></ActionForm> : null}
        </div>
      </Card>

      <h2 className="mb-3 mt-8 text-lg">Ответы ({answers.length})</h2>
      <ul className="grid gap-3">
        {answers.map((x) => {
          const accepted = t.accepted_answer_id === x.id;
          return (
            <li key={x.id}>
              <Card as="article" className={clsx(accepted && 'ring-2 ring-success/50', x.hidden_at && 'opacity-60')}>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <Avatar name={x.author_name} size={28} /><span className="font-semibold">{x.author_name}</span><span className="text-subtle">{formatDateTime(x.created_at)}</span>
                  {accepted ? <Badge tone="success" icon={CheckCircle2}>Лучший ответ</Badge> : null}
                  {x.hidden_at ? <Badge tone="warning">Скрыт модератором</Badge> : null}
                </div>
                <div className="prose-plain mt-3 text-[0.95rem] leading-relaxed">{x.body}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {canAccept && !accepted && !x.hidden_at ? <ActionForm action={acceptAnswerAction.bind(null, t.id, x.id)}><SubmitButton className="btn btn-secondary btn-sm">Отметить как решение</SubmitButton></ActionForm> : null}
                  {x.author_id === actor.id && !x.hidden_at ? (
                    <Dialog trigger="Редактировать" triggerClassName="btn btn-ghost btn-sm" title="Редактировать ответ">
                      <ActionForm action={editQaAction.bind(null, 'answer', x.id, path)} closeOnSuccess className="grid gap-3"><TextArea label="Текст" name="body" defaultValue={x.body} rows={6} required /><SubmitButton>Сохранить</SubmitButton></ActionForm>
                    </Dialog>
                  ) : null}
                  {moderator && !x.hidden_at ? <ActionForm action={hideQaAction.bind(null, 'answer', x.id, path)}><ConfirmSubmit confirmLabel="Скрыть ответ">Скрыть</ConfirmSubmit></ActionForm> : null}
                </div>
              </Card>
            </li>
          );
        })}
        {answers.length === 0 ? <li className="text-sm text-muted">Пока никто не ответил. Будьте первым!</li> : null}
      </ul>

      <Card as="section" aria-labelledby="reply" className="mt-6">
        <h2 id="reply" className="text-lg">Ваш ответ</h2>
        <ActionForm action={answerThreadAction.bind(null, t.id)} resetOnSuccess className="mt-3 grid gap-3">
          <TextArea label="Ответ" name="body" rows={5} required maxLength={6000} />
          <SubmitButton pendingLabel="Публикуем…">Опубликовать ответ</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
