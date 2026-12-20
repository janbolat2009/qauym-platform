import Link from 'next/link';
import type { Metadata } from 'next';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { translate } from '@/lib/interface-language';
import { pageCtx, requestLanguage } from '@/server/page';
import { calendarItems, KIND_LABELS, type CalendarItem, type EventKind } from '@/server/domain/events';
import { podsForActor } from '@/server/domain/pods';
import { LinkTabs } from '@/components/client';
import { EmptyState, PageHeader } from '@/components/ui';
import { addDays, formatDayKey, formatTime, kzDayKey, kzDayStart, kzWeekStart, monthTitle, weekdayShort } from '@/lib/time';

export const metadata: Metadata = { title: 'Календарь' };
export const dynamic = 'force-dynamic';

const VIEWS = ['month', 'week', 'list'] as const;
type View = (typeof VIEWS)[number];
const KIND_STYLE: Record<EventKind, string> = {
  pod_meeting: 'bg-forest text-white',
  webinar: 'bg-mint text-ink',
  deadline: 'bg-warning-soft text-warning',
  duel: 'bg-info-soft text-info',
  general: 'bg-mist text-forest-deep',
  personal: 'bg-mist-soft text-forest',
  reminder: 'bg-info-soft text-info',
};
const WEEK_HEAD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export default async function CalendarPage({ searchParams }: PageProps<'/app/calendar'>) {
  const sp = await searchParams;
  const view: View = VIEWS.includes(sp.view as View) ? (sp.view as View) : 'month';
  const today = kzDayKey();
  const anchor = typeof sp.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const pod = typeof sp.pod === 'string' && sp.pod ? sp.pod : undefined;
  const kind = typeof sp.kind === 'string' && sp.kind in KIND_LABELS ? (sp.kind as EventKind) : undefined;

  const [y, m] = anchor.split('-').map(Number);
  const monthFirst = `${y}-${String(m).padStart(2, '0')}-01`;
  let from: string, to: string, prev: string, next: string;
  if (view === 'month') {
    from = kzWeekStart(monthFirst);
    const nextMonth = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    to = addDays(kzWeekStart(addDays(nextMonth, -1)), 7);
    prev = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
    next = nextMonth;
  } else if (view === 'week') {
    from = kzWeekStart(anchor);
    to = addDays(from, 7);
    prev = addDays(from, -7);
    next = to;
  } else {
    from = anchor;
    to = addDays(anchor, 30);
    prev = addDays(anchor, -30);
    next = to;
  }

  const [{ actor, db }, language] = await Promise.all([pageCtx(), requestLanguage()]);
  const t = (value: string) => translate(language, value);
  const [items, pods] = await Promise.all([
    calendarItems(db, actor, { from: kzDayStart(from), to: kzDayStart(to), podId: pod, kinds: kind ? [kind] : undefined }),
    podsForActor(db, actor),
  ]);
  const byDay = new Map<string, CalendarItem[]>();
  for (const it of items) {
    const k = kzDayKey(it.startsAt);
    byDay.set(k, [...(byDay.get(k) ?? []), it]);
  }
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { view, date: anchor, pod, kind, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/app/calendar?${p.toString()}`;
  };
  const title = view === 'month' ? monthTitle(y, m - 1) : view === 'week' ? `${formatDayKey(from)} — ${formatDayKey(addDays(to, -1))}` : `С ${formatDayKey(from)}`;
  const days = Array.from({ length: Math.round((kzDayStart(to).getTime() - kzDayStart(from).getTime()) / 86400_000) }, (_, i) => addDays(from, i));

  return (
    <>
      <PageHeader title={t('Календарь')} description={t('Встречи, сроки и личные события.')} actions={<Link className="btn btn-primary" href="/app/calendar/personal">＋ {t('Создать событие')}</Link>} />
      <LinkTabs param="view" layoutId="cal-view" tabs={[
        { value: 'month', label: t('Месяц'), href: href({ view: 'month' }) },
        { value: 'week', label: t('Неделя'), href: href({ view: 'week' }) },
        { value: 'list', label: t('Список'), href: href({ view: 'list', date: view === 'list' ? anchor : today }) },
      ]} />
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link href={href({ date: prev })} className="btn btn-secondary btn-sm !px-2.5" aria-label={t('Назад')}><ChevronLeft className="size-4" aria-hidden /></Link>
          <Link href={href({ date: next })} className="btn btn-secondary btn-sm !px-2.5" aria-label={t('Вперёд')}><ChevronRight className="size-4" aria-hidden /></Link>
          <h2 className="ml-1 min-w-0 flex-1 wrap-break-word font-display text-xl font-extrabold first-letter:uppercase" aria-live="polite">{title}</h2>
          <Link href={href({ date: today })} className="btn btn-ghost btn-sm ml-auto lg:ml-2">{t('Сегодня')}</Link>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Фильтры')}>
          <Link href={href({ kind: undefined })} className="chip" aria-current={!kind ? 'true' : undefined}>{t('Все')}</Link>
          {(['pod_meeting', 'webinar', 'deadline', 'general', 'personal', 'reminder'] as EventKind[]).map((k) => (
            <Link key={k} href={href({ kind: k })} className="chip" aria-current={kind === k ? 'true' : undefined}>{t(KIND_LABELS[k])}</Link>
          ))}
          {pods.length > 1 ? pods.map((p) => (
            <Link key={p.id} href={href({ pod: pod === p.id ? undefined : p.id })} className="chip" aria-current={pod === p.id ? 'true' : undefined}>{p.name}</Link>
          )) : null}
        </div>
      </div>

      {view === 'month' ? (
        <>
          <div className="card hidden overflow-hidden md:block">
            <div className="grid grid-cols-7 border-b border-line bg-mist-soft/50">
              {WEEK_HEAD.map((d,i) => <div key={d} className={clsx('px-3 py-2 text-sm font-semibold',i>=5?'bg-mist text-forest':'text-subtle')}>{d}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {days.map((d, i) => {
                const list = byDay.get(d) ?? [];
                const inMonth = d.slice(0, 7) === monthFirst.slice(0, 7);
                return (
                  <div key={d} className={clsx('min-h-28 border-b border-r border-line p-2 [&:nth-child(7n)]:border-r-0', i%7>=5 && 'bg-mist-soft/45', !inMonth && 'opacity-65', d===today && 'ring-1 ring-inset ring-forest/40')}>
                    <div className={clsx('tabular mb-1 grid size-7 place-items-center rounded-full text-xs font-semibold', d === today ? 'bg-forest text-white' : inMonth ? 'text-ink' : 'text-subtle/70')}>
                      {Number(d.slice(8))}
                    </div>
                    <ul className="grid gap-1">
                      {list.slice(0, 3).map((it) => (
                        <li key={it.id}><Pill it={it} /></li>
                      ))}
                      {list.length > 3 ? <li><Link href={href({ view: 'list', date: d })} className="px-1 text-xs font-semibold text-forest hover:underline">ещё {list.length - 3}</Link></li> : null}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="md:hidden"><AgendaList days={days.filter((d) => d.slice(0, 7) === monthFirst.slice(0, 7))} byDay={byDay} today={today} /></div>
        </>
      ) : view === 'week' ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-7">
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            return (
              <section key={d} aria-label={formatDayKey(d, { weekday: true })} className={clsx('card min-w-0 p-3', d === today && 'ring-2 ring-forest/40')}>
                <h3 className="flex items-baseline gap-2 text-sm"><span className="font-semibold uppercase text-subtle">{weekdayShort(d)}</span><span className="tabular font-display text-lg font-extrabold">{Number(d.slice(8))}</span></h3>
                <ul className="mt-2 grid gap-1.5">
                  {list.length ? list.map((it) => <li key={it.id}><Pill it={it} showTime /></li>) : <li className="text-xs text-subtle">Нет событий</li>}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <AgendaList days={days} byDay={byDay} today={today} />
      )}
      {items.length === 0 && view !== 'list' ? <p className="mt-4 text-sm text-muted">В этом периоде событий нет.</p> : null}
    </>
  );
}

function Pill({ it, showTime }: { it: CalendarItem; showTime?: boolean }) {
  const cancelled = it.status === 'cancelled';
  return (
    <Link href={it.href} title={`${KIND_LABELS[it.kind]}: ${it.title}`}
      className={clsx('block truncate rounded-lg px-1.5 py-1 text-xs font-semibold leading-tight hover:opacity-85', KIND_STYLE[it.kind], cancelled && 'line-through opacity-60')}>
      <span className="tabular mr-1 font-medium opacity-80">{formatTime(it.startsAt)}</span>
      {showTime ? <span className="block whitespace-normal">{it.title}</span> : it.title}
      <span className="sr-only">{cancelled ? ' (отменено)' : ''}, {KIND_LABELS[it.kind]}</span>
    </Link>
  );
}

function AgendaList({ days, byDay, today }: { days: string[]; byDay: Map<string, CalendarItem[]>; today: string }) {
  const withItems = days.filter((d) => byDay.get(d)?.length);
  if (!withItems.length) return <EmptyState icon={CalendarDays} title="Событий нет" text="В выбранном периоде нет встреч и дедлайнов." />;
  return (
    <ol className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {withItems.map((d) => (
        <li key={d}>
          <h3 className="mb-2 text-sm font-semibold first-letter:uppercase text-subtle">{d === today ? 'Сегодня · ' : ''}{formatDayKey(d, { weekday: true })}</h3>
          <ul className="card divide-y divide-line">
            {byDay.get(d)!.map((it) => (
              <li key={it.id}>
                <Link href={it.href} className="flex items-center gap-3 px-4 py-3 hover:bg-mist-soft/40">
                  <span className="tabular w-12 shrink-0 text-sm font-semibold text-forest">{formatTime(it.startsAt)}</span>
                  <span className={clsx('size-2.5 shrink-0 rounded-full', KIND_STYLE[it.kind].split(' ')[0])} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block wrap-break-word text-sm font-semibold', it.status === 'cancelled' && 'line-through opacity-60')}>{it.title}</span>
                    <span className="block wrap-break-word text-xs text-subtle">{KIND_LABELS[it.kind]}{it.meta ? ` · ${it.meta}` : ''}{it.status === 'cancelled' ? ' · отменено' : ''}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
