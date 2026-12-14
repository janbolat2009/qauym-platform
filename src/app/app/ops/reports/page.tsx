import Link from 'next/link';
import type { Metadata } from 'next';
import { staffCtx, isUuid } from '@/server/page';
import { can, isOps } from '@/server/authz';
import { cycleSummary, listCycles } from '@/server/domain/reports';
import { createCycleAction } from '@/app/actions/staff';
import { OpsTabs } from '@/components/ops-tabs';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Badge, Card, EmptyState, ExamBadge, PageHeader, TextField } from '@/components/ui';
import { addDays, formatDateTime, formatDayKey, kzWeekStart } from '@/lib/time';

export const metadata: Metadata = { title: 'Отчёты · Operations' };
export const dynamic = 'force-dynamic';

export default async function OpsReports({ searchParams }: PageProps<'/app/ops/reports'>) {
  const sp = await searchParams;
  const { actor, db } = await staffCtx((a) => can(a, 'ops.reports.manage'));
  const cycles = await listCycles(db);
  const selected = typeof sp.cycle === 'string' && isUuid(sp.cycle) ? sp.cycle : cycles.find((c) => new Date(c.opens_at) <= new Date())?.id;
  const summary = selected ? await cycleSummary(db, actor, selected).catch(() => null) : null;
  const nextMonday = addDays(kzWeekStart(), 7);
  const missing = summary?.rows.filter((r) => !r.report_id).length ?? 0;
  const late = summary?.rows.filter((r) => r.is_late).length ?? 0;

  return (
    <>
      <PageHeader title="Недельные отчёты" description="Сбор открывается в понедельник 00:00 и закрывается через 7 дней (время Астаны). Поздняя сдача разрешена и отмечается." back={{ href: '/app/ops', label: 'Operations' }} />
      <OpsTabs limited={!isOps(actor)} />
      <div className="grid gap-5 lg:grid-cols-[1fr_2.2fr]">
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="new-cycle">
            <h2 id="new-cycle" className="text-lg">Открыть сбор</h2>
            <ActionForm action={createCycleAction} className="mt-3 grid gap-3">
              <TextField label="Неделя начинается (понедельник)" name="startsOn" type="date" required defaultValue={kzWeekStart()} hint={`Следующая неделя: ${formatDayKey(nextMonday)}`} />
              <SubmitButton className="btn btn-secondary">Открыть сбор</SubmitButton>
            </ActionForm>
          </Card>
          <Card as="section" aria-labelledby="cycles" className="!p-0 overflow-hidden">
            <h2 id="cycles" className="px-5 pt-5 text-lg">Все сборы</h2>
            <ul className="mt-2 divide-y divide-line">
              {cycles.map((c) => (
                <li key={c.id}>
                  <Link href={`/app/ops/reports?cycle=${c.id}`} aria-current={c.id === selected ? 'true' : undefined}
                    className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm hover:bg-mist-soft/50 aria-[current=true]:bg-mist-soft aria-[current=true]:font-semibold">
                    <span>Неделя {formatDayKey(String(c.starts_on))}</span>
                    <span className="tabular text-xs text-subtle">сдано {c.submitted}{c.late ? `, поздно ${c.late}` : ''}</span>
                  </Link>
                </li>
              ))}
              {!cycles.length ? <li className="px-5 py-4 text-sm text-muted">Сборов пока не было.</li> : null}
            </ul>
          </Card>
        </div>

        {summary ? (
          <section aria-labelledby="summary">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="summary" className="text-xl">Неделя {formatDayKey(String(summary.cycle.starts_on))}</h2>
              <p className="text-sm text-muted">Срок: {formatDateTime(summary.cycle.due_at)} · нет отчёта: {missing} · поздно: {late}</p>
            </div>
            <ul className="grid gap-3">
              {summary.rows.map((r) => (
                <li key={r.pod_id} className="card card-pad">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2"><ExamBadge exam={r.exam} /><Link className="font-semibold hover:text-forest" href={`/app/ops/pods/${r.pod_id}`}>{r.exam} Pod {r.number}</Link><span className="text-sm text-muted">· {r.mentor ?? 'без ментора'}</span></span>
                    {r.report_id ? <Badge tone={r.is_late ? 'warning' : 'success'}>{r.is_late ? 'Сдан поздно' : 'Сдан вовремя'}{r.version > 1 ? ` · версия ${r.version}` : ''}</Badge> : <Badge tone="danger">Нет отчёта</Badge>}
                  </div>
                  {r.report_id ? (
                    <details className="mt-3 text-sm">
                      <summary className="cursor-pointer font-medium text-forest">Открыть отчёт ({r.author}, {formatDateTime(r.submitted_at)})</summary>
                      <dl className="mt-3 grid gap-3">
                        {([['Что сделано', r.done], ['Встречи', r.meetings], ['Посещаемость', r.attendance_notes], ['Проблемы', r.problems], ['Нужна помощь', r.help_needed]] as const).map(([k, v]) => v ? (
                          <div key={k}><dt className="text-xs font-semibold uppercase tracking-[0.05em] text-subtle">{k}</dt><dd className="prose-plain mt-0.5 whitespace-pre-line">{v}</dd></div>
                        ) : null)}
                      </dl>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : <EmptyState title="Выберите сбор" text="Или откройте новый сбор слева." />}
      </div>
    </>
  );
}
