import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import clsx from 'clsx';
import { CheckCircle2, ChevronDown } from 'lucide-react';
import { pageCtx, requestLanguage, orNotFound, isUuid } from '@/server/page';
import { getThread } from '@/server/domain/community';
import { acceptAnswerAction, answerThreadAction, editQaAction, hideQaAction } from '@/app/actions/study';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Dialog } from '@/components/client';
import { Avatar, Badge, Card, PageHeader, TextArea } from '@/components/ui';
import { localeFor, translate } from '@/lib/interface-language';

export const metadata: Metadata = { title: 'Вопрос' };
export const dynamic = 'force-dynamic';

export default async function ThreadPage({ params }: PageProps<'/app/qa/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [{ actor, db }, language] = await Promise.all([pageCtx(), requestLanguage()]);
  const t = (value: string) => translate(language, value);
  const formatter = new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Almaty' });
  const date = (value: string | Date) => formatter.format(new Date(value));
  const { thread, answers, canAccept, moderator } = await orNotFound(db.asUser(actor.id, (q) => getThread(q, actor, id)));
  const path = `/app/qa/${id}`;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={{ href: '/app/qa', label: t('Вопросы и ответы') }} eyebrow={thread.exam === 'GENERAL' ? t('Общее') : `${thread.exam}${thread.topic ? ` · ${thread.topic}` : ''}`} title={thread.title}
        actions={thread.status === 'solved' ? <Badge tone="success" icon={CheckCircle2}>{t('Решено')}</Badge> : null} />
      <Card as="article">
        {thread.hidden_at && <Badge tone="warning" className="mb-3">Скрыт модератором</Badge>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><Avatar name={thread.author_name} size={32} /><span className="min-w-0 wrap-break-word font-semibold">{thread.author_name}</span><span className="text-subtle">{date(thread.created_at)}{thread.edited_at ? ' · изменено' : ''}</span></div>
        <div className="prose-plain mt-4 text-[0.97rem] leading-relaxed">{thread.body}</div>
        <div className="mt-4 flex flex-wrap gap-2">
          {thread.author_id === actor.id && !thread.hidden_at ? (
            <Dialog trigger="Редактировать" triggerClassName="btn btn-ghost btn-sm" title="Редактировать вопрос">
              <ActionForm action={editQaAction.bind(null, 'thread', thread.id, path)} closeOnSuccess className="grid gap-3"><TextArea label="Текст" name="body" defaultValue={thread.body} rows={8} required /><SubmitButton>Сохранить</SubmitButton></ActionForm>
            </Dialog>
          ) : null}
          {moderator && !thread.hidden_at ? <ActionForm action={hideQaAction.bind(null, 'thread', thread.id, '/app/qa')}><ConfirmSubmit confirmLabel="Скрыть вопрос">Скрыть</ConfirmSubmit></ActionForm> : null}
        </div>
      </Card>

      <h2 className="mb-3 mt-8 text-lg">{t('Ответы')} ({answers.length})</h2>
      <ul className="grid gap-3">
        {answers.map((x) => {
          const accepted = thread.accepted_answer_id === x.id;
          return (
            <li key={x.id}>
              <Card as="article" className={clsx(accepted && 'border-s-success border-s-2', x.hidden_at && 'opacity-60')}>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <Avatar name={x.author_name} size={28} /><span className="font-semibold">{x.author_name}</span><span className="text-subtle">{date(x.created_at)}</span>
                  {accepted ? <Badge tone="success" icon={CheckCircle2}>{t('Лучший ответ')}</Badge> : null}
                  {x.hidden_at ? <Badge tone="warning">Скрыт модератором</Badge> : null}
                </div>
                <div className="prose-plain mt-3 text-[0.95rem] leading-relaxed">{x.body}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {canAccept && !thread.hidden_at && !accepted && !x.hidden_at ? <ActionForm action={acceptAnswerAction.bind(null, thread.id, x.id)}><SubmitButton className="btn btn-secondary btn-sm">{t('Отметить как решение')}</SubmitButton></ActionForm> : null}
                  {x.author_id === actor.id && !thread.hidden_at && !x.hidden_at ? (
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
        {answers.length === 0 ? <li className="text-sm text-muted">{t('Пока никто не ответил.')}</li> : null}
      </ul>

      {!thread.hidden_at && (
        <details className="qa-reply card mt-6" open={answers.length === 0}>
          <summary className="workspace-control flex min-h-14 items-center justify-between gap-3 rounded-[var(--radius-card)] px-4 font-semibold hover:bg-mist-soft/40 sm:px-5">
            {t('Ваш ответ')}
            <ChevronDown className="qa-reply-chevron size-4 shrink-0 text-calm transition-transform" aria-hidden />
          </summary>
          <div className="qa-reply-fields px-4 pb-4 pt-2 sm:px-5 sm:pb-5">
            <ActionForm action={answerThreadAction.bind(null, thread.id)} resetOnSuccess className="grid gap-3">
              <TextArea label={t('Ответ')} name="body" rows={5} required maxLength={6000} />
              <SubmitButton className="btn btn-primary justify-self-start" pendingLabel={t('Публикуем…')}>{t('Опубликовать ответ')}</SubmitButton>
            </ActionForm>
          </div>
        </details>
      )}
    </div>
  );
}
