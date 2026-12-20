import Link from 'next/link';
import type { Metadata } from 'next';
import { Target, ClipboardCheck, CalendarCheck, Swords } from 'lucide-react';
import { pageCtx, requestLanguage } from '@/server/page';
import { computeProgress, PERIOD_LABELS, type PeriodKey } from '@/server/domain/progress';
import { podsForActor } from '@/server/domain/pods';
import { BarChart, Ring } from '@/components/charts';
import { LinkTabs } from '@/components/client';
import { Card, PageHeader, ProgressBar, Stat } from '@/components/ui';
import { kzDayStart } from '@/lib/time';
import { localeFor, translate } from '@/lib/interface-language';

export const metadata: Metadata = { title: 'Прогресс' };
export const dynamic = 'force-dynamic';

const PERIODS = Object.keys(PERIOD_LABELS) as PeriodKey[];
const pct = (c: number, t: number) => (t ? Math.round((c / t) * 100) : 0);

export default async function ProgressPage({ searchParams }: PageProps<'/app/progress'>) {
  const sp = await searchParams;
  const period: PeriodKey = PERIODS.includes(sp.period as PeriodKey) ? (sp.period as PeriodKey) : '7d';
  const [{ actor, db }, language] = await Promise.all([pageCtx(), requestLanguage()]);
  const t = (value: string) => translate(language, value);
  const formatter = new Intl.DateTimeFormat(localeFor(language), { day: 'numeric', month: 'long', timeZone: 'Asia/Almaty' });
  const pods = await podsForActor(db, actor);
  const pod = pods.find((p) => p.id === sp.pod);
  const p = await computeProgress(db, actor, period, pod?.id ?? null);
  const acc = pct(p.accuracy.correct, p.accuracy.total);
  const prevAcc = p.previous?.accuracyTotal ? pct(p.previous.accuracyCorrect, p.previous.accuracyTotal) : null;
  const att = p.attendance;
  const counted = att.present + att.absent;
  const hasMeetings = counted + att.excused + att.unmarked > 0;
  const lessonTotal = p.lessons.player + p.lessons.manual;
  const accuracyDelta = prevAcc === null || !p.accuracy.total ? null : acc - prevAcc;
  const href = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ period, pod: pod?.id, ...patch })) if (v) q.set(k, v);
    return `/app/progress?${q.toString()}`;
  };

  return (
    <>
      <PageHeader title={t('Прогресс')} description={formatter.formatRange(kzDayStart(p.range.from), kzDayStart(p.range.to))} />
      <LinkTabs param="period" layoutId="period-tab" tabs={PERIODS.map((k) => ({ value: k, label: t(PERIOD_LABELS[k]), href: href({ period: k }) }))} />
      {pods.length > 1 ? (
        <div className="-mt-2 mb-5 flex flex-wrap gap-2" role="group" aria-label="Pod">
          <Link href={href({ pod: undefined })} className="chip" aria-current={!pod ? 'true' : undefined}>{t('Все Pod')}</Link>
          {pods.map((x) => <Link key={x.id} href={href({ pod: x.id })} className="chip max-w-full wrap-break-word" aria-current={pod?.id === x.id ? 'true' : undefined}>{x.name}</Link>)}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><Stat icon={Target} label={t('Точность ответов')} value={p.accuracy.total ? `${acc}%` : '—'} hint={p.accuracy.total ? <>{p.accuracy.correct}/{p.accuracy.total}{accuracyDelta !== null && accuracyDelta !== 0 && <> · <span className={accuracyDelta > 0 ? 'text-success' : 'text-danger'}>{accuracyDelta > 0 ? '+' : ''}{accuracyDelta} {t('п.п.')}</span></>}</> : null} /></Card>
        <Card><Stat icon={ClipboardCheck} label={t('Задания сданы')} value={`${p.assignments.submitted}/${p.assignments.assigned}`} hint={`${t('Вовремя')}: ${p.assignments.onTime} · ${t('Поздно')}: ${p.assignments.late}`} /></Card>
        <Card><Stat icon={CalendarCheck} label={t('Активные дни')} value={`${p.activeDays}/${p.range.days}`} hint={`${t('Дней подряд')}: ${p.streak}`} /></Card>
        <Card><Stat icon={Swords} label={t('Дуэли')} value={String(p.duels.wins + p.duels.draws + p.duels.losses)} hint={`${t('Победы')}: ${p.duels.wins} · ${t('Ничьи')}: ${p.duels.draws} · ${t('Поражения')}: ${p.duels.losses}`} /></Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card as="section" aria-labelledby="activity">
          <h2 id="activity" className="text-lg">{t('Активность по дням')}</h2>
          {p.series.some((day) => day.answers > 0) ? (
            <>
              <BarChart className="mt-4" height={160} label={t('Ответы по дням')} data={p.series.map((d) => ({ key: d.day, label: d.day.slice(8), value: d.answers, secondary: d.correct }))} />
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-xs text-subtle">
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-sage" aria-hidden />{t('Ответы')}</span>
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-forest" aria-hidden />{t('Верные')}</span>
              </p>
            </>
          ) : <p className="mt-2 text-sm text-muted">{t('За этот период вы не отвечали на вопросы.')}</p>}
        </Card>
        <Card as="section" aria-labelledby="acc">
          <h2 id="acc" className="text-lg">{t('Точность по экзаменам')}</h2>
          {p.accuracy.byExam.length ? (
            <ul className="mt-4 grid gap-4">
              {p.accuracy.byExam.map((e) => (
                <li key={e.exam}>
                  <div className="flex justify-between text-sm"><span className="font-semibold">{e.exam}</span><span className="tabular text-muted">{pct(e.correct, e.total)}% · {e.correct}/{e.total}</span></div>
                  <ProgressBar className="mt-1.5" value={e.correct} max={e.total} label={`Точность ${e.exam}`} />
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-muted">{t('За этот период вы не отвечали на вопросы.')}</p>}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <Card as="section" aria-labelledby="att" className="min-w-0">
          <h2 id="att" className="text-h3">{t('Встречи Pod')}</h2>
          {hasMeetings ? (
            <>
              <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4">
                <Ring value={att.present} max={counted} label={`${t('Посещаемость')}: ${counted ? `${pct(att.present, counted)}%` : t('Не отмечено')}`} />
                <dl className="grid min-w-0 gap-1.5 text-sm">
                  {([
                    ['Присутствие', att.present], ['Пропуски', att.absent],
                    ['Уважительная причина', att.excused], ['Не отмечено', att.unmarked],
                  ] as const).map(([label, count]) => (
                    <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                      <dt className="wrap-break-word text-muted">{t(label)}</dt>
                      <dd className="tabular font-semibold">{count}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <p className="mt-3 text-xs text-subtle">{t('Процент считается по отмеченным присутствиям и пропускам.')}</p>
            </>
          ) : <p className="mt-2 text-sm text-muted">{t('За этот период встреч не было.')}</p>}
        </Card>
        <Card as="section" aria-labelledby="les" className="min-w-0">
          <h2 id="les" className="text-h3">{t('Уроки')}</h2>
          {lessonTotal ? (
            <>
              <p className="tabular mt-2 font-display text-3xl font-semibold">{lessonTotal}</p>
              <p className="text-sm text-muted">{t('Просмотрено за период')}{p.lessons.manual ? ` · ${t('Отмечено вручную')}: ${p.lessons.manual}` : ''}</p>
            </>
          ) : <p className="mt-2 text-sm text-muted">{t('За этот период уроки не завершены.')}</p>}
          <Link href="/app/lessons" className="link mt-3 inline-block text-sm">{t('Открыть материалы')}</Link>
        </Card>
      </div>
    </>
  );
}
