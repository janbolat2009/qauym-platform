import Link from 'next/link';
import type { Metadata } from 'next';
import { ClipboardList, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { myAssignments, STATUS_LABELS, type SubmissionStatus } from '@/server/domain/assignments';
import { podsForActor } from '@/server/domain/pods';
import { EmptyState, PageHeader, SubmissionBadge, Card, Stat } from '@/components/ui';
import { LinkTabs } from '@/components/client';
import { formatDateTime, relativeFromNow } from '@/lib/time';

export const metadata: Metadata = { title: 'Задания' };
export const dynamic = 'force-dynamic';

const FILTERS: { value: string; label: string; match: (s: SubmissionStatus) => boolean }[] = [
  { value: 'open', label: 'Открытые', match: (s) => s === 'pending' || s === 'overdue' },
  { value: 'done', label: 'Сданные', match: (s) => s === 'on_time' || s === 'late' },
  { value: 'closed', label: 'Закрытые', match: (s) => s === 'closed_missing' },
  { value: 'all', label: 'Все', match: () => true },
];

export default async function AssignmentsPage({ searchParams }: PageProps<'/app/assignments'>) {
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.value === sp.status) ?? FILTERS[0];
  const pod = typeof sp.pod === 'string' ? sp.pod : undefined;
  const { actor, db } = await pageCtx();
  const [all, pods] = await Promise.all([myAssignments(db, actor), podsForActor(db, actor)]);
  const scoped = pod ? all.filter((a) => a.podId === pod) : all;
  const list = scoped.filter((a) => filter.match(a.status));
  if (filter.value === 'open') list.sort((x, y) => +new Date(x.dueAt) - +new Date(y.dueAt));
  const q = (status: string) => `/app/assignments?status=${status}${pod ? `&pod=${pod}` : ''}`;
  const counts = Object.fromEntries(FILTERS.map((f) => [f.value, scoped.filter((a) => f.match(a.status)).length]));

  return (
    <>
      <PageHeader title="Задания" description="Отслеживайте сроки и выполненные задания своего Pod." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card><Stat icon={Clock} label="К выполнению" value={scoped.filter(a=>a.status==='pending').length}/></Card>
        <Card><Stat icon={AlertCircle} label="Просрочено" value={scoped.filter(a=>a.status==='overdue').length}/></Card>
        <Card><Stat icon={CheckCircle2} label="Сдано" value={counts.done}/></Card>
      </div>
      {pods.length > 1 ? (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Фильтр по Pod">
          <Link href={`/app/assignments?status=${filter.value}`} className={`chip ${!pod ? 'chip-on' : ''}`} aria-current={!pod ? 'true' : undefined}>Все Pod</Link>
          {pods.map((p) => (
            <Link key={p.id} href={`/app/assignments?status=${filter.value}&pod=${p.id}`} className={`chip ${pod === p.id ? 'chip-on' : ''}`} aria-current={pod === p.id ? 'true' : undefined}>{p.name}</Link>
          ))}
        </div>
      ) : null}
      <LinkTabs param="status" tabs={FILTERS.map((f) => ({ value: f.value, label: <>{f.label} <span className="tabular ml-1 text-xs text-subtle">{counts[f.value]}</span></>, href: q(f.value) }))} />
      {list.length ? (
        <div className="card overflow-x-auto">
          <table className="table">
            <caption className="sr-only">Задания: {filter.label.toLowerCase()}</caption>
            <thead><tr><th scope="col">Задание</th><th scope="col" className="hidden sm:table-cell">Pod</th><th scope="col">Срок</th><th scope="col">Статус</th></tr></thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id} className={a.status==='overdue'?'bg-danger-soft/25':undefined}>
                  <td><Link href={`/app/assignments/${a.id}`} className="font-semibold text-ink hover:text-forest">{a.title}</Link><span className="block text-xs text-subtle sm:hidden">{a.podName}</span></td>
                  <td className="hidden text-muted sm:table-cell">{a.podName}</td>
                  <td className="tabular whitespace-nowrap text-sm">{formatDateTime(a.dueAt)}<span className="block text-xs text-subtle">{a.status === 'pending' ? relativeFromNow(a.dueAt) : STATUS_LABELS[a.status]}</span></td>
                  <td><SubmissionBadge status={a.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={ClipboardList} title={filter.value === 'open' ? 'Открытых заданий нет' : 'Здесь пока пусто'}
          text={actor.memberPodIds.length ? 'Новые задания появятся, когда ментор их выдаст.' : 'Задания выдаются участникам Pod.'} />
      )}
    </>
  );
}
