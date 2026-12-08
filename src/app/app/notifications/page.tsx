import Link from 'next/link';
import type { Metadata } from 'next';
import clsx from 'clsx';
import { Bell } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { markNotificationsReadAction } from '@/app/actions/auth';
import { EmptyState, PageHeader } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Уведомления' };
export const dynamic = 'force-dynamic';

export default async function NotificationsPage() {
  const { actor, db } = await pageCtx();
  const items = await db.query(`select * from notifications where user_id=$1 order by created_at desc limit 100`, [actor.id]);
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Уведомления" description={unread ? `Непрочитанных: ${unread}` : 'Все уведомления прочитаны'}
        actions={unread ? <form action={markNotificationsReadAction}><button className="btn btn-secondary btn-sm">Отметить все прочитанными</button></form> : null} />
      {items.length ? (
        <ul className="card divide-y divide-line">
          {items.map((n) => {
            const inner = (
              <>
                <span className={clsx('mt-1.5 size-2.5 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-forest')} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={clsx('block text-sm', !n.read_at && 'font-semibold')}>{n.title}{!n.read_at ? <span className="sr-only"> (новое)</span> : null}</span>
                  {n.body ? <span className="block truncate text-sm text-muted">{n.body}</span> : null}
                  <span className="tabular text-xs text-subtle">{formatDateTime(n.created_at)}</span>
                </span>
              </>
            );
            const safe = typeof n.link === 'string' && n.link.startsWith('/') && !n.link.startsWith('//');
            return <li key={n.id}>{safe ? <Link href={n.link} className="flex gap-3 px-4 py-3.5 hover:bg-mist-soft/40">{inner}</Link> : <div className="flex gap-3 px-4 py-3.5">{inner}</div>}</li>;
          })}
        </ul>
      ) : <EmptyState icon={Bell} title="Уведомлений пока нет" text="Здесь появятся новые задания, напоминания о встречах, ответы ментора и вызовы на дуэль." />}
    </div>
  );
}
