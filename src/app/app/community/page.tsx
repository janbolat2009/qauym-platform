import Link from 'next/link';
import type { Metadata } from 'next';
import { Hash, MessageCircleQuestion, Users } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { myChannels } from '@/server/domain/community';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { relativeFromNow } from '@/lib/time';

export const metadata: Metadata = { title: 'Сообщество' };
export const dynamic = 'force-dynamic';

type Channel = Awaited<ReturnType<typeof myChannels>>[number];

function List({ items }: { items: Channel[] }) {
  return (
    <ul className="card divide-y divide-line">
      {items.map((c) => (
        <li key={c.id}>
          <Link href={`/app/community/${c.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-mist-soft/40">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-mist-soft text-forest">{c.kind === 'community' ? <Hash className="size-5" aria-hidden /> : <Users className="size-5" aria-hidden />}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{c.title}</span><span className="text-xs text-subtle">{c.last_at ? `Последнее сообщение ${relativeFromNow(c.last_at)}` : 'Пока без сообщений'}</span></span>
            {c.unread ? <Badge tone="dark">{c.unread} новых</Badge> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function CommunityPage() {
  const { actor, db } = await pageCtx();
  const channels = await myChannels(db, actor);
  const community = channels.filter((c) => c.kind === 'community');
  const pods = channels.filter((c) => c.kind !== 'community');
  return (
    <>
      <PageHeader title="Сообщество" description="Общие каналы и чаты ваших Pod. Будьте вежливы — модераторы могут скрывать сообщения." actions={<Link href="/app/qa" className="btn btn-secondary"><MessageCircleQuestion className="size-4" aria-hidden /> Вопросы и ответы</Link>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="pods-ch"><h2 id="pods-ch" className="mb-3 text-lg">Чаты Pod</h2>{pods.length ? <List items={pods} /> : <Card><p className="text-sm text-muted">Чат Pod появится, когда вас добавят в Pod.</p></Card>}</section>
        <section aria-labelledby="comm-ch"><h2 id="comm-ch" className="mb-3 text-lg">Общие каналы</h2>{community.length ? <List items={community} /> : <EmptyState title="Каналов пока нет" />}</section>
      </div>
    </>
  );
}
