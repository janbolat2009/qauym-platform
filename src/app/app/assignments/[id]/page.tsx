import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExternalLink, LifeBuoy } from 'lucide-react';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { getAssignment } from '@/server/domain/assignments';
import { submitWorkAction } from '@/app/actions/study';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Badge, Card, Checkbox, KeyValue, PageHeader, SubmissionBadge, TextArea, TextField } from '@/components/ui';
import { formatDateTime, relativeFromNow } from '@/lib/time';

export const metadata: Metadata = { title: 'Задание' };
export const dynamic = 'force-dynamic';

export default async function AssignmentPage({ params }: PageProps<'/app/assignments/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { assignment: a, isRecipient, canManage, submission, status } = await orNotFound(getAssignment(db, actor, id));
  const closed = a.status === 'closed';
  const materials = (a.materials ?? []) as { label: string; url: string }[];

  return (
    <>
      <PageHeader
        eyebrow={a.podName}
        title={a.title}
        back={{ href: '/app/assignments', label: 'Задания' }}
        actions={canManage ? <Link href={`/app/mentor/${a.pod_id}/assignments/${a.id}`} className="btn btn-secondary">Сдачи участников</Link> : null}
      />
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="task">
            <h2 id="task" className="sr-only">Описание задания</h2>
            <KeyValue items={[
              ['Срок сдачи', <span key="d" className="tabular">{formatDateTime(a.due_at)} <span className="text-subtle">· {relativeFromNow(a.due_at)}</span></span>],
              ['Статус', status ? <SubmissionBadge key="s" status={status} /> : closed ? <Badge tone="neutral">Приём закрыт</Badge> : <Badge tone="info">Открыто</Badge>],
            ]} />
            <div className="prose-plain mt-5 border-t border-line pt-5 text-[0.95rem] leading-relaxed text-ink">{a.description || 'Ментор не добавил описание.'}</div>
            {materials.length ? (
              <div className="mt-5">
                <h3 className="text-sm font-semibold text-subtle">Материалы</h3>
                <ul className="mt-2 grid gap-2">
                  {materials.map((m) => (
                    <li key={m.url}><a href={m.url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1.5">{m.label} <ExternalLink className="size-3.5" aria-hidden /></a></li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Card>
        </div>

        {isRecipient ? (
          <Card as="section" aria-labelledby="submit" className="content-start">
            <h2 id="submit" className="text-lg">{submission ? 'Ваша работа' : 'Сдать работу'}</h2>
            {submission ? (
              <p className="mt-1 text-sm text-muted">
                Последняя версия: {submission.version}, {formatDateTime(submission.submitted_at)}.
                {submission.is_late ? ' Сдано после срока.' : ''}
              </p>
            ) : <p className="mt-1 text-sm text-muted">Добавьте ответ текстом и/или ссылку на документ. После срока работу можно сдать, но она будет отмечена как поздняя.</p>}
            {closed ? (
              <div className="mt-4">
                {submission ? <div className="prose-plain rounded-2xl bg-mist-soft/60 p-4 text-sm">{submission.content || '—'}</div> : null}
                <p className="mt-3 text-sm font-medium text-ink">Ментор закрыл приём работ. Изменения больше не принимаются.</p>
              </div>
            ) : (
              <ActionForm action={submitWorkAction.bind(null, a.id)} className="mt-4 grid gap-4">
                <TextArea label="Ответ" name="content" rows={8} maxLength={10000} defaultValue={submission?.content ?? ''} />
                <TextField label="Ссылка на работу" name="linkUrl" type="url" inputMode="url" placeholder="https://docs.google.com/…" defaultValue={submission?.link_url ?? ''} hint="Только https-ссылки." />
                <Checkbox name="needsHelp" label="Мне нужна помощь ментора по этому заданию" />
                <SubmitButton pendingLabel="Сохраняем…">{submission ? 'Обновить работу' : 'Сдать работу'}</SubmitButton>
              </ActionForm>
            )}
            <Link href={`/app/help?pod=${a.pod_id}&assignment=${a.id}`} className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-forest hover:underline"><LifeBuoy className="size-4" aria-hidden /> Задать вопрос ментору</Link>
          </Card>
        ) : (
          <Card as="section" className="content-start">
            <p className="text-sm text-muted">Вы видите это задание как ментор или сотрудник Operations. Сдать работу могут только участники, которым оно было выдано.</p>
          </Card>
        )}
      </div>
    </>
  );
}
