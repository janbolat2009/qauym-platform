import Link from 'next/link';
import type { Metadata } from 'next';
import clsx from 'clsx';
import { Crown, Trophy } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { activeSeason, latestPublication, standings, weeklyPodium } from '@/server/domain/duels';
import { podsForActor } from '@/server/domain/pods';
import { LinkTabs } from '@/components/client';
import { Avatar, Card, EmptyState, PageHeader } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Лидерборд' };
export const dynamic = 'force-dynamic';

type Row = { rank: number; userId: string; name: string; avatarUrl: string | null; points: number; wins: number; draws: number; losses: number };

export default async function LeaderboardPage({ searchParams }: PageProps<'/app/leaderboard'>) {
  const sp = await searchParams;
  const { actor, db } = await pageCtx();
  const pods = await podsForActor(db, actor);
  const pod = pods.find((p) => p.id === sp.pod);
  const tab = sp.tab === 'live' ? 'live' : 'published';
  const scope = pod ? 'pod' : 'global';
  const [season, publication, podium] = await Promise.all([
    activeSeason(db, scope, pod?.id), latestPublication(db, scope, pod?.id), pod ? Promise.resolve([]) : weeklyPodium(db),
  ]);
  const live = season ? await standings(db, season.id, 100) : [];
  const rows: Row[] = tab === 'live'
    ? live.map((r, i) => ({ rank: i + 1, userId: r.user_id, name: r.display_name, avatarUrl: r.avatar_url, points: r.points, wins: r.wins, draws: r.draws, losses: r.losses }))
    : ((publication?.snapshot ?? []) as Row[]);
  const base = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { pod: pod?.id, tab, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/app/leaderboard?${p.toString()}`;
  };

  return (
    <>
      <PageHeader title="Лидерборд" description="Рейтинг по итогам дуэлей: победа +3, ничья +1. Официальную таблицу публикуют Operations (общий рейтинг) и менторы (рейтинг Pod)." />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Рейтинг">
        <Link href={base({ pod: undefined })} className="chip" aria-current={!pod ? 'true' : undefined}>Общий</Link>
        {pods.map((p) => <Link key={p.id} href={base({ pod: p.id })} className="chip" aria-current={pod?.id === p.id ? 'true' : undefined}>{p.name}</Link>)}
      </div>

      {!pod && podium.length ? (
        <section aria-labelledby="podium" className="mb-6">
          <h2 id="podium" className="mb-3 text-lg">Лучшие за эту неделю</h2>
          <ol className="grid gap-3 sm:grid-cols-3">
            {podium.map((p, i) => (
              <li key={p.user_id} className={clsx('card card-pad flex items-center gap-3', i === 0 && 'bg-forest text-ivory')}>
                <span className={clsx('tabular grid size-9 place-items-center rounded-full font-display font-extrabold', i === 0 ? 'bg-mint text-ink' : 'bg-mist-soft text-forest')}>{i + 1}</span>
                <Avatar name={p.display_name} url={p.avatar_url} />
                <span className="min-w-0 flex-1 truncate font-semibold">{p.display_name}</span>
                <span className="tabular font-display text-xl font-extrabold">{p.points}</span>
                {i === 0 ? <Crown className="size-5 text-mint" aria-label="Первое место" /> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <LinkTabs param="tab" layoutId="lb-tab" tabs={[
        { value: 'published', label: 'Опубликованная таблица', href: base({ tab: 'published' }) },
        { value: 'live', label: 'Текущие очки', href: base({ tab: 'live' }) },
      ]} />
      <p className="mb-4 text-sm text-muted">
        {tab === 'published'
          ? publication ? `Опубликовано ${formatDateTime(publication.published_at)}${publication.publisher ? ` · ${publication.publisher}` : ''}.` : 'Таблица ещё не публиковалась.'
          : `Сезон: ${season?.title ?? '—'}. Обновляется сразу после каждой дуэли.`}
      </p>
      {rows.length ? (
        <Card className="!p-0 overflow-hidden">
          <table className="table">
            <caption className="sr-only">Рейтинг {pod ? pod.name : 'общий'}</caption>
            <thead><tr><th scope="col" className="w-14">#</th><th scope="col">Участник</th><th scope="col" className="text-right">Очки</th><th scope="col" className="hidden text-right sm:table-cell">П / Н / П</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.userId} className={clsx(r.userId === actor.id && 'bg-mist-soft/60')}>
                  <td className="tabular font-display text-base font-extrabold text-forest">{r.rank}</td>
                  <td><span className="flex items-center gap-3"><Avatar name={r.name} url={r.avatarUrl} size={30} /><span className="font-semibold">{r.name}{r.userId === actor.id ? <span className="font-normal text-subtle"> (вы)</span> : null}</span></span></td>
                  <td className="tabular text-right font-display text-base font-extrabold">{r.points}</td>
                  <td className="tabular hidden text-right text-muted sm:table-cell">{r.wins} / {r.draws} / {r.losses}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : <EmptyState icon={Trophy} title={tab === 'published' ? 'Пока нечего показать' : 'В этом сезоне ещё не было дуэлей'} text={<Link href="/app/duels" className="link">Сыграть дуэль</Link>} />}
    </>
  );
}
