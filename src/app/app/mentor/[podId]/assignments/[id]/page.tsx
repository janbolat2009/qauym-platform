import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExternalLink } from 'lucide-react';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { assignmentBoard } from '@/server/domain/assignments';
import { closeAssignmentAction } from '@/app/actions/staff';
import { ActionForm, ConfirmSubmit } from '@/components/forms';
import { Badge, Card, PageHeader, SubmissionBadge } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Сдачи участников' };
export const dynamic = 'force-dynamic';

export default async function BoardPage({ params }: PageProps<'/app/mentor/[podId]/assignments/[id]'>) {
  const { podId, id } = await params;
  if (!isUuid(podId) || !isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { assignment: a, rows } = await orNotFound(assignmentBoard(db, actor, id));
  if (a.pod_id !== podId) notFound();
  const path = `/app/mentor/${podId}/assignments/${id}`;
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  return (
    <>
      <PageHeader title={a.title} eyebrow={`Срок: ${formatDateTime(a.due_at)}`} back={{ href: `/app/mentor/${podId}?tab=assignments`, label: 'Задания Pod' }}
        actions={a.status === 'open' ? <ActionForm action={closeAssignmentAction.bind(null, id, path)}><ConfirmSubmit className="btn btn-secondary" confirmLabel="Закрыть приём работ">Закрыть приём</ConfirmSubmit></ActionForm> : <Badge tone="neutral">Приём закрыт {a.closed_at ? formatDateTime(a.closed_at) : ''}</Badge>} />
      <div className="mb-5 flex flex-wrap gap-2 text-sm">
        <Badge tone="success">Вовремя: {count('on_time')}</Badge><Badge tone="warning">Поздно: {count('late')}</Badge>
        <Badge tone="info">Ожидают: {count('pending')}</Badge><Badge tone="danger">Просрочено: {count('overdue')}</Badge>
        <Badge tone="neutral">Не сдано (закрыто): {count('closed_missing')}</Badge>
      </div>
      <p className="mb-4 text-sm text-muted">Список получателей зафиксирован в момент выдачи ({rows.length}). Переведённые или новые участники не добавляются задним числом.</p>
      <ul className="grid gap-3">
        {rows.map((r) => (
          <li key={r.user_id}>
            <Card>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{r.display_name}</span>
                <SubmissionBadge status={r.status} />
                {r.needs_help ? <Badge tone="warning">Просит помощи</Badge> : null}
                {r.submitted_at ? <span className="tabular text-xs text-subtle">{formatDateTime(r.submitted_at)} · версия {r.version}</span> : null}
              </div>
              {r.content ? <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold text-forest">Ответ</summary><p className="prose-plain mt-2 rounded-2xl bg-mist-soft/50 p-3 text-sm">{r.content}</p></details> : null}
              {r.link_url ? <a href={r.link_url} target="_blank" rel="noopener noreferrer" className="link mt-2 inline-flex items-center gap-1 text-sm">Работа по ссылке <ExternalLink className="size-3.5" aria-hidden /></a> : null}
            </Card>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm"><Link className="link" href={`/app/assignments/${id}`}>Открыть задание</Link></p>
    </>
  );
}
