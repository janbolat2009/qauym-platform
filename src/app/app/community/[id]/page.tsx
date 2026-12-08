import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { channelHistory, markRead } from '@/server/domain/community';
import { canManagePod, isOps } from '@/server/authz';
import { Chat } from '@/components/chat';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Чат' };
export const dynamic = 'force-dynamic';

export default async function ChannelPage({ params }: PageProps<'/app/community/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const [ch] = await db.query(`select id, title, kind, pod_id from chat_channels where id=$1`, [id]);
  if (!ch) notFound();
  const history = await orNotFound(channelHistory(db, actor, id));
  await db.tx((q) => markRead(q, actor, id));
  return (
    <>
      <PageHeader title={ch.title} back={{ href: '/app/community', label: 'Сообщество' }} description={ch.kind === 'community' ? 'Общий канал для всех участников' : 'Чат участников и ментора Pod'} />
      <Chat channelId={id} meId={actor.id} initial={history} canModerate={isOps(actor) || Boolean(ch.pod_id && canManagePod(actor, ch.pod_id))} />
    </>
  );
}
