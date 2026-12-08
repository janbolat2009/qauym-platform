import type { Metadata } from 'next';
import { staffCtx } from '@/server/page';
import { can, EXAMS } from '@/server/authz';
import { dailySchedule } from '@/server/domain/banks';
import { publishNowAction, scheduleDailyAction, unscheduleDailyAction } from '@/app/actions/banks';
import { OpsTabs } from '@/components/ops-tabs';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { LinkTabs } from '@/components/client';
import { Badge, Card, ExamBadge, PageHeader, SelectField, TextField } from '@/components/ui';
import { Notice } from '@/components/staff-ui';
import { addDays, formatDayKey, kzDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Вопрос дня · Operations' };
export const dynamic = 'force-dynamic';

export default async function DailySchedulePage({ searchParams }: PageProps<'/app/ops/schedule'>) {
  const sp = await searchParams;
  const exam = EXAMS.includes(sp.exam as never) ? (sp.exam as string) : 'SAT';
  const { actor, db } = await staffCtx((a) => can(a, 'ops.banks.manage'));
  const today = kzDayKey();
  const [slots, candidates] = await Promise.all([
    dailySchedule(db, actor, today),
    db.query<{ id: string; stem: string; section: string; times: number }>(
      `select qu.id, qv.stem, qu.section, (select count(*)::int from daily_question_schedule s where s.question_id=qu.id) as times
         from questions qu join content_banks b on b.id=qu.bank_id and b.kind='daily'
         join question_versions qv on qv.question_id=qu.id and qv.version=qu.current_version
        where qu.deleted_at is null and qu.exam=$1 order by times, qu.created_at limit 300`, [exam]),
  ]);
  const mine = slots.filter((s) => s.exam === exam);
  const bySlot = new Map(mine.map((s) => [String(s.publish_date).slice(0, 10), s]));
  const days = Array.from({ length: 21 }, (_, i) => addDays(today, i - 3));
  const firstGap = days.find((d) => d >= today && !bySlot.has(d)) ?? addDays(today, 21);

  return (
    <>
      <PageHeader title="Вопрос дня" description="Один вопрос в день для каждого экзамена. Засчитывается первый ответ участника. Новый день начинается в 00:00 по Астане." back={{ href: '/app/ops', label: 'Operations' }} />
      <OpsTabs />
      <LinkTabs param="exam" layoutId="daily-exam" tabs={EXAMS.map((e) => ({ value: e, label: e, href: `/app/ops/schedule?exam=${e}` }))} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="plan">
            <h2 id="plan" className="text-lg">Запланировать {exam}</h2>
            {candidates.length ? (
              <ActionForm action={scheduleDailyAction} className="mt-3 grid gap-3">
                <input type="hidden" name="exam" value={exam} />
                <TextField label="Дата" name="date" type="date" required min={today} defaultValue={firstGap} />
                <SelectField label="Вопрос из банка «Вопрос дня»" name="questionId" required
                  options={candidates.map((c) => ({ value: c.id, label: `${c.times ? `(уже был ×${c.times}) ` : ''}${c.section}: ${c.stem.slice(0, 90)}` }))}
                  hint="Сначала идут вопросы, которые ещё не показывались." />
                <SubmitButton>Запланировать</SubmitButton>
              </ActionForm>
            ) : <Notice tone="warning">В банке «Вопрос дня» нет вопросов {exam}. Загрузите их в разделе «Банки вопросов».</Notice>}
          </Card>
          <Card as="section" aria-labelledby="now">
            <h2 id="now" className="text-lg">Опубликовать сейчас</h2>
            <p className="mt-1 text-sm text-muted">Если на сегодня вопроса нет, ближайший запланированный переносится на сегодня.</p>
            <ActionForm action={publishNowAction.bind(null, exam)} className="mt-3">
              <SubmitButton className="btn btn-secondary" disabled={bySlot.has(today)}>{bySlot.has(today) ? 'На сегодня уже есть вопрос' : `Опубликовать ${exam} на сегодня`}</SubmitButton>
            </ActionForm>
          </Card>
        </div>
        <Card as="section" aria-labelledby="cal" className="!p-0 overflow-hidden">
          <h2 id="cal" className="px-5 pt-5 text-lg">Расписание {exam}</h2>
          <ul className="mt-2 divide-y divide-line">
            {days.map((d) => {
              const s = bySlot.get(d);
              const past = d < today;
              return (
                <li key={d} className={`flex flex-wrap items-start justify-between gap-3 px-5 py-3 ${d === today ? 'bg-mist-soft/60' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold first-letter:uppercase">{formatDayKey(d)}{d === today ? <Badge tone="brand" className="ml-2">сегодня</Badge> : null}</p>
                    {s ? <p className="mt-0.5 line-clamp-2 text-sm text-muted">{s.stem}</p> : <p className={`mt-0.5 text-sm ${past ? 'text-subtle' : 'text-warning'}`}>{past ? 'Не было вопроса' : 'Не запланировано'}</p>}
                  </div>
                  {s ? (
                    <span className="flex items-center gap-2">
                      <span className="tabular text-xs text-subtle">ответов: {s.answers}</span>
                      {d > today && !s.answers ? <ActionForm action={unscheduleDailyAction.bind(null, s.id)}><ConfirmSubmit className="btn btn-ghost btn-sm" confirmLabel="Снять">Снять</ConfirmSubmit></ActionForm> : null}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
      <p className="mt-4 flex items-center gap-2 text-xs text-subtle"><ExamBadge exam={exam} /> Заменить вопрос, на который уже отвечали, нельзя — это защищает честность первого ответа.</p>
    </>
  );
}
