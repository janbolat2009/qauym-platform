import Link from 'next/link';
import type { Metadata } from 'next';
import { staffCtx } from '@/server/page';
import { agentQueue, canWorkQueue, isSupportStaff, TICKET_CATEGORY, TICKET_STATUS } from '@/server/domain/support';
import { LinkTabs } from '@/components/client';
import { Badge, EmptyState, PageHeader } from '@/components/ui';
import { relativeFromNow } from '@/lib/time';

export const metadata: Metadata = { title: 'Очередь поддержки' };
export const dynamic = 'force-dynamic';

const FILTERS = [['active', 'Активные'], ['open', 'Новые'], ['in_progress', 'В работе'], ['waiting', 'Ждут ответа'], ['resolved', 'Решённые']] as const;

export default async function SupportQueue({ searchParams }: PageProps<'/app/support'>) {
  const sp = await searchParams;
  const filter = FILTERS.some(([v]) => v === sp.status) ? (sp.status as string) : 'active';
  const { actor, db } = await staffCtx(isSupportStaff);
  const all = await agentQueue(db, actor, filter === 'active' ? undefined : filter);
  const list = filter === 'active' ? all.filter((t) => t.status !== 'resolved') : all;
  const queues = ['operations', 'technical'].filter((q) => canWorkQueue(actor, q));
  return (
    <>
      <PageHeader title="Очередь поддержки" description={`Ваши очереди: ${queues.map((q) => (q === 'operations' ? 'учёба и Pod' : 'технические')).join(', ')}. Обращения других очередей не видны.`} />
      <LinkTabs param="status" layoutId="support-tab" tabs={FILTERS.map(([value, label]) => ({ value, label, href: `/app/support?status=${value}` }))} />
      {list.length ? (
        <ul className="grid gap-3">
          {list.map((t) => (
            <li key={t.id}>
              <Link href={`/app/help/tickets/${t.id}`} className="card card-pad group flex flex-wrap items-start justify-between gap-3 hover:shadow-lift">
                <span className="min-w-0">
                  <span className="block font-semibold group-hover:text-forest">{t.subject}</span>
                  <span className="text-sm text-muted">{t.author} · {TICKET_CATEGORY[t.category] ?? t.category} · {relativeFromNow(t.updated_at)}</span>
                </span>
                <span className="flex flex-wrap gap-2">
                  {t.assignee ? <Badge tone="neutral">{t.assignee_id === actor.id ? 'у вас' : t.assignee}</Badge> : <Badge tone="warning">не назначено</Badge>}
                  <Badge tone={t.status === 'resolved' ? 'success' : t.status === 'open' ? 'danger' : 'brand'}>{TICKET_STATUS[t.status]}</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="Обращений нет" text="Когда участник напишет в поддержку, обращение появится здесь." />}
    </>
  );
}
