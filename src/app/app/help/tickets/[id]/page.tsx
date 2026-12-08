import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { getTicket, TICKET_CATEGORY, TICKET_STATUS } from '@/server/domain/support';
import { ticketReplyAction, ticketUpdateAction } from '@/app/actions/study';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Avatar, Badge, Card, KeyValue, PageHeader, TextArea } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Обращение' };
export const dynamic = 'force-dynamic';

export default async function TicketPage({ params }: PageProps<'/app/help/tickets/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { ticket: t, messages, isAgent, isOwner } = await orNotFound(getTicket(db, actor, id));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={{ href: isAgent && !isOwner ? '/app/support' : '/app/help?tab=support', label: isAgent && !isOwner ? 'Очередь поддержки' : 'Поддержка' }}
        eyebrow={`Обращение №${t.number}`} title={t.subject}
        actions={<Badge tone={t.status === 'resolved' ? 'success' : t.status === 'waiting' ? 'warning' : 'info'}>{TICKET_STATUS[t.status]}</Badge>} />
      <Card className="mb-4"><KeyValue items={[['Категория', TICKET_CATEGORY[t.category]], ['Автор', t.author], ['Создано', formatDateTime(t.created_at)], ['Исполнитель', t.assignee ?? 'Не назначен']]} /></Card>
      <ol className="grid gap-3">
        {messages.map((m) => (
          <li key={m.id}><Card className={m.author_id === t.user_id ? '' : 'bg-mist-soft/50'}>
            <div className="flex items-center gap-3 text-sm"><Avatar name={m.display_name} size={28} /><span className="font-semibold">{m.display_name}</span>{m.author_id !== t.user_id ? <Badge tone="dark">Поддержка</Badge> : null}<span className="text-subtle">{formatDateTime(m.created_at)}</span></div>
            <p className="prose-plain mt-3 text-[0.95rem]">{m.body}</p>
          </Card></li>
        ))}
      </ol>
      <Card className="mt-5">
        <ActionForm action={ticketReplyAction.bind(null, id)} resetOnSuccess className="grid gap-3">
          <TextArea label={t.status === 'resolved' ? 'Написать (обращение откроется снова)' : 'Сообщение'} name="body" rows={4} required maxLength={4000} />
          <SubmitButton pendingLabel="Отправляем…">Отправить</SubmitButton>
        </ActionForm>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          {isOwner && t.status !== 'resolved' ? <ActionForm action={ticketUpdateAction.bind(null, id)}><input type="hidden" name="status" value="resolved" /><SubmitButton className="btn btn-ghost btn-sm">Вопрос решён</SubmitButton></ActionForm> : null}
          {isAgent && !isOwner ? (
            <>
              {t.assignee_id !== actor.id ? <ActionForm action={ticketUpdateAction.bind(null, id)}><input type="hidden" name="assignToMe" value="on" /><input type="hidden" name="status" value="in_progress" /><SubmitButton className="btn btn-secondary btn-sm">Взять в работу</SubmitButton></ActionForm> : null}
              {t.status !== 'resolved' ? <ActionForm action={ticketUpdateAction.bind(null, id)}><input type="hidden" name="status" value="resolved" /><SubmitButton className="btn btn-secondary btn-sm">Отметить решённым</SubmitButton></ActionForm> : null}
            </>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
