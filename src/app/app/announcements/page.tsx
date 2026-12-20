import type { Metadata } from 'next';
import Link from 'next/link';
import { Megaphone, Pin } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { can } from '@/server/authz';
import { announcementsFor } from '@/server/domain/organization';
import { Avatar, EmptyState, PageHeader } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Объявления' };

const AUDIENCE: Record<string, string> = { all: 'Для всех', exam: 'Для участников экзамена', pod: 'Для вашего Pod', staff: 'Для команды', department: '' };

export default async function AnnouncementsPage() {
  const { actor, db } = await pageCtx();
  const list = await announcementsFor(db, actor, 100);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Объявления" description="Новости QAUYM, ваших групп и департаментов."
        actions={can(actor, 'content.announcements.publish') ? <Link href="/app/org/announcements" className="btn btn-secondary">Опубликовать</Link> : undefined} />
      {list.length ? (
        <ul className="grid gap-4">
          {list.map((n) => (
            <li key={n.id} className="card card-pad">
              <div className="flex items-center gap-3">
                <Avatar name={n.author ?? 'QAUYM'} url={n.author_avatar} size={36} />
                <p className="min-w-0 text-sm text-subtle">
                  <span className="font-semibold text-ink">{n.author ?? 'QAUYM'}</span>, {formatDateTime(n.published_at)}
                  <span className="block">{n.audience === 'department' && n.dept_name ? <Link href={`/app/departments/${n.dept_slug}`} className="link">{n.dept_name}</Link> : AUDIENCE[n.audience]}</span>
                </p>
              </div>
              <h2 className="mt-3 flex items-center gap-2 text-h2 text-ink">{n.pinned ? <Pin className="size-4 shrink-0 text-gold" aria-label="Закреплено" /> : null}{n.title}</h2>
              <p className="prose-plain mt-2 text-[0.95rem] text-muted">{n.body}</p>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={Megaphone} title="Объявлений пока нет" text="Когда руководство или ваш департамент что-то опубликует, это появится здесь и в уведомлениях." />}
    </div>
  );
}
