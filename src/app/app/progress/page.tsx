import Link from 'next/link';
import type { Metadata } from 'next';
import { Target, ClipboardCheck, CalendarCheck, Swords } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { computeProgress, PERIOD_LABELS, type PeriodKey } from '@/server/domain/progress';
import { podsForActor } from '@/server/domain/pods';
import { BarChart, Ring } from '@/components/charts';
import { LinkTabs } from '@/components/client';
import { Card, PageHeader, ProgressBar, Stat } from '@/components/ui';
import { formatDayKey, plural } from '@/lib/time';

export const metadata: Metadata = { title: 'Прогресс' };
export const dynamic = 'force-dynamic';

const PERIODS = Object.keys(PERIOD_LABELS) as PeriodKey[];
const pct = (c: number, t: number) => (t ? Math.round((c / t) * 100) : 0);

function Delta({ now, before, unit = '' }: { now: number; before: number | null | undefined; unit?: string }) {
  if (before == null) return null;
  const d = now - before;
  if (d === 0) return <span className="text-xs text-subtle">как в прошлом периоде</span>;
  return <span className={d > 0 ? 'text-xs font-semibold text-success' : 'text-xs font-semibold text-danger'}>{d > 0 ? '+' : ''}{d}{unit} к прошлому периоду</span>;
}

export default async function ProgressPage({ searchParams }: PageProps<'/app/progress'>) {
  const sp = await searchParams;
  const period: PeriodKey = PERIODS.includes(sp.period as PeriodKey) ? (sp.period as PeriodKey) : '7d';
  const { actor, db } = await pageCtx();
  const pods = await podsForActor(db, actor);
  const pod = pods.find((p) => p.id === sp.pod);
  const p = await computeProgress(db, actor, period, pod?.id ?? null);
  const acc = pct(p.accuracy.correct, p.accuracy.total);
  const prevAcc = p.previous ? pct(p.previous.accuracyCorrect, p.previous.accuracyTotal) : null;
  const att = p.attendance;
  const attTotal = att.present + att.absent + att.excused + att.unmarked;
  const href = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ period, pod: pod?.id, ...patch })) if (v) q.set(k, v);
    return `/app/progress?${q.toString()}`;
  };

  return (
    <>
      <PageHeader title="Прогресс" description={`${formatDayKey(p.range.from)} — ${formatDayKey(p.range.to)} · по времени Астаны. Считаются только ваши реальные действия на платформе.`} />
      <LinkTabs param="period" layoutId="period-tab" tabs={PERIODS.map((k) => ({ value: k, label: PERIOD_LABELS[k], href: href({ period: k }) }))} />
      {pods.length > 1 ? (
        <div className="-mt-2 mb-5 flex flex-wrap gap-2" role="group" aria-label="Pod">
          <Link href={href({ pod: undefined })} className="chip" aria-current={!pod ? 'true' : undefined}>Все Pod</Link>
          {pods.map((x) => <Link key={x.id} href={href({ pod: x.id })} className="chip" aria-current={pod?.id === x.id ? 'true' : undefined}>{x.name}</Link>)}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><Stat icon={Target} label="Точность ответов" value={p.accuracy.total ? `${acc}%` : '—'} hint={<>{p.accuracy.correct} из {p.accuracy.total} · <Delta now={acc} before={prevAcc} unit=" п.п." /></>} /></Card>
        <Card><Stat icon={ClipboardCheck} label="Задания сданы" value={`${p.assignments.submitted}/${p.assignments.assigned}`} hint={`вовремя ${p.assignments.onTime}, поздно ${p.assignments.late}`} /></Card>
        <Card><Stat icon={CalendarCheck} label="Активные дни" value={`${p.activeDays}/${p.range.days}`} hint={`серия: ${p.streak} ${plural(p.streak, 'день', 'дня', 'дней')} подряд`} /></Card>
        <Card><Stat icon={Swords} label="Дуэли" value={String(p.duels.wins + p.duels.draws + p.duels.losses)} hint={`победы ${p.duels.wins} · ничьи ${p.duels.draws} · поражения ${p.duels.losses}`} /></Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card as="section" aria-labelledby="activity">
          <h2 id="activity" className="text-lg">Активность по дням</h2>
          <BarChart className="mt-4" height={160} label="Ответы по дням" data={p.series.map((d) => ({ key: d.day, label: d.day.slice(8), value: d.answers, secondary: d.correct }))} />
          <p className="mt-2 flex gap-4 text-xs text-subtle"><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-sage" aria-hidden />Ответы</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-forest" aria-hidden />Верные</span></p>
        </Card>
        <Card as="section" aria-labelledby="acc">
          <h2 id="acc" className="text-lg">Точность по экзаменам</h2>
          {p.accuracy.byExam.length ? (
            <ul className="mt-4 grid gap-4">
              {p.accuracy.byExam.map((e) => (
                <li key={e.exam}>
                  <div className="flex justify-between text-sm"><span className="font-semibold">{e.exam}</span><span className="tabular text-muted">{pct(e.correct, e.total)}% · {e.correct}/{e.total}</span></div>
                  <ProgressBar className="mt-1.5" value={e.correct} max={e.total} label={`Точность ${e.exam}`} />
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-muted">За этот период вы не отвечали на вопросы.</p>}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <Card as="section" aria-labelledby="att" className="flex items-center gap-5">
          <Ring value={att.present} max={attTotal || 1} label={attTotal ? `${pct(att.present, attTotal)}%` : '—'} sub="посещаемость" />
          <div>
            <h2 id="att" className="text-lg">Встречи Pod</h2>
            <p className="mt-1 text-sm text-muted">Был(а): {att.present} · отсутствовал(а): {att.absent} · уваж. причина: {att.excused} · не отмечено: {att.unmarked}</p>
            <p className="mt-1 text-xs text-subtle">«Не отмечен» не считается пропуском.</p>
          </div>
        </Card>
        <Card as="section" aria-labelledby="les">
          <h2 id="les" className="text-lg">Уроки</h2>
          <p className="tabular mt-2 font-display text-3xl font-extrabold">{p.lessons.player + p.lessons.manual}</p>
          <p className="text-sm text-muted">просмотрено за период{p.lessons.manual ? ` (отмечено вручную: ${p.lessons.manual})` : ''}</p>
        </Card>
      </div>
    </>
  );
}
