import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { getHelpRequest } from '@/server/domain/support';
import { helpReplyAction, helpResolveAction } from '@/app/actions/study';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Avatar, Badge, Card, PageHeader, TextArea } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Запрос помощи' };
export const dynamic = 'force-dynamic';

export default async function HelpRequestPage({ params }: PageProps<'/app/help/requests/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { request: r, replies, canReply, isAuthor } = await orNotFound(getHelpRequest(db, actor, id));
  const open = r.status !== 'resolved';
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={{ href: isAuthor ? '/app/help' : `/app/mentor/${r.pod_id}?tab=help`, label: isAuthor ? 'Помощь' : 'Рабочее пространство' }}
        eyebrow={`${r.exam} Pod ${r.number}`} title={r.assignment_title ? `Помощь: ${r.assignment_title}` : 'Запрос помощи'}
        actions={<Badge tone={open ? 'info' : 'success'}>{open ? 'Открыт' : 'Закрыт'}</Badge>} />
      <ol className="grid gap-3">
        <li><Card><Meta name={r.author} at={r.created_at} /><p className="prose-plain mt-3 text-[0.95rem]">{r.description}</p></Card></li>
        {replies.map((x) => <li key={x.id}><Card className={x.author_id === r.user_id ? '' : 'bg-mist-soft/50'}><Meta name={x.display_name} at={x.created_at} /><p className="prose-plain mt-3 text-[0.95rem]">{x.body}</p></Card></li>)}
      </ol>
      {canReply && open ? (
        <Card className="mt-5">
          <ActionForm action={helpReplyAction.bind(null, id)} resetOnSuccess className="grid gap-3">
            <TextArea label="Ответ" name="body" rows={4} required maxLength={4000} />
            <div className="flex flex-wrap gap-2"><SubmitButton pendingLabel="Отправляем…">Отправить</SubmitButton></div>
          </ActionForm>
          <ActionForm action={helpResolveAction.bind(null, id)} className="mt-3"><SubmitButton className="btn btn-ghost btn-sm">{isAuthor ? 'Мне помогли — закрыть запрос' : 'Закрыть запрос'}</SubmitButton></ActionForm>
        </Card>
      ) : null}
      {!open ? <p className="mt-4 text-sm text-muted">Запрос закрыт {r.resolved_at ? formatDateTime(r.resolved_at) : ''}.</p> : null}
    </div>
  );
}

function Meta({ name, at }: { name: string; at: Date }) {
  return <div className="flex items-center gap-3 text-sm"><Avatar name={name} size={28} /><span className="font-semibold">{name}</span><span className="text-subtle">{formatDateTime(at)}</span></div>;
}
