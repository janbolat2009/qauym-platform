import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarClock } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { canManageCore } from '@/server/authz';
import { orgShow } from '@/server/nav';
import { CORE_DEFAULTS, coreSeries, everyWeekday } from '@/server/domain/meeting-series';
import { moveCoreMeetingAction, saveCoreSeriesAction, stopCoreSeriesAction } from '@/app/actions/org';
import { cancelMeetingAction } from '@/app/actions/staff';
import { OrgTabs } from '@/components/ops-tabs';
import { Dialog } from '@/components/client';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Avatar, Card, EmptyState, PageHeader, SelectField, TextArea, TextField } from '@/components/ui';
import { formatDate, formatTime, KZ_TZ_LABEL, toKzLocalInput } from '@/lib/time';

export const metadata: Metadata = { title: 'Core team' };
export const dynamic = 'force-dynamic';

const PATH = '/app/org/core';
const WEEKDAYS = [[1, 'Понедельник'], [2, 'Вторник'], [3, 'Среда'], [4, 'Четверг'], [5, 'Пятница'], [6, 'Суббота'], [0, 'Воскресенье']] as const;

export default async function CoreTeamPage() {
  const { actor, db } = await staffCtx(canManageCore);
  const { series: s, meetings, team } = await coreSeries(db, actor);
  const now = new Date();
  return (
    <>
      <PageHeader title="Core team" description={s
        ? `${s.title}: ${everyWeekday(s.weekday)} в ${s.start_time}. Сайт сам добавляет встречи в календарь и присылает напоминания.`
        : 'Еженедельная встреча основателей и Heads. Сохраните расписание, и сайт сам добавит встречи в календарь.'} />
      <OrgTabs show={orgShow(actor)} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
        <Card as="section" aria-labelledby="schedule" className="self-start">
          <h2 id="schedule" className="text-lg">Расписание</h2>
          <ActionForm action={saveCoreSeriesAction} className="mt-3 grid gap-3">
            <TextField label="Название" name="title" required maxLength={160} defaultValue={s?.title ?? CORE_DEFAULTS.title} />
            <div className="grid gap-3 sm:grid-cols-3">
              {/* key: a form reset after saving would otherwise bring back the previous option */}
              <SelectField key={`day-${s?.weekday}`} label="День" name="weekday" defaultValue={String(s?.weekday ?? CORE_DEFAULTS.weekday)}
                options={WEEKDAYS.map(([value, label]) => ({ value: String(value), label }))} />
              <TextField label="Начало" name="time" type="time" required defaultValue={s?.start_time ?? CORE_DEFAULTS.time} />
              <TextField label="Минут" name="durationMin" type="number" min={15} max={480} required defaultValue={s?.duration_min ?? CORE_DEFAULTS.durationMin} />
            </div>
            <p className="hint">Время: {KZ_TZ_LABEL}. Новый день или время заменят будущие встречи.</p>
            <SelectField key={`format-${s?.meeting_format}`} label="Формат" name="meetingFormat" defaultValue={s?.meeting_format ?? 'online'}
              options={[{ value: 'online', label: 'Онлайн' }, { value: 'offline', label: 'Очно' }]} />
            <TextField label="Ссылка на звонок" name="meetingUrl" type="url" placeholder="https://meet.google.com/…" defaultValue={s?.meeting_url ?? ''}
              hint="Одна на все недели. Можно добавить позже." />
            <TextField label="Место" name="location" maxLength={300} defaultValue={s?.location ?? ''} hint="Для очного формата" />
            <TextArea label="Описание" name="description" rows={3} maxLength={4000} defaultValue={s?.description ?? ''} />
            <SubmitButton pendingLabel="Сохраняем…">{s ? 'Сохранить изменения' : 'Включить расписание'}</SubmitButton>
          </ActionForm>
          {s ? (
            <ActionForm action={stopCoreSeriesAction} className="mt-5 border-t border-line pt-4">
              <p className="mb-3 text-sm text-muted">Будущие встречи отменятся, команда получит сообщение.</p>
              <ConfirmSubmit confirmLabel="Да, остановить">Остановить расписание</ConfirmSubmit>
            </ActionForm>
          ) : null}
        </Card>

        <div className="grid content-start gap-8">
          <section aria-labelledby="next">
            <h2 id="next" className="mb-3 text-lg">Ближайшие встречи</h2>
            {meetings.length ? (
              <ul className="card row-list overflow-hidden">
                {meetings.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <Link href={`/app/calendar/${m.id}`} className="min-w-0 flex-1 basis-48 hover:underline">
                      <span className="block font-semibold text-ink first-letter:uppercase">{formatDate(m.starts_at, { weekday: true })}</span>
                      <span className="tabular text-sm text-subtle">{formatTime(m.starts_at)}–{formatTime(m.ends_at)}</span>
                    </Link>
                    {m.status === 'cancelled' ? <span className="status status-blocked">{m.rescheduled_to ? 'Перенесена' : 'Пропущена'}</span>
                      : new Date(m.starts_at) > now ? (
                        <span className="flex flex-wrap gap-2">
                          <Dialog title="Перенести встречу" trigger="Перенести" triggerClassName="btn btn-secondary btn-sm" description="Изменится только эта неделя. Команда получит сообщение.">
                            <ActionForm action={moveCoreMeetingAction.bind(null, m.id)} className="grid gap-4" closeOnSuccess>
                              <TextField id="move-start" label="Новое время" name="startLocal" type="datetime-local" required defaultValue={toKzLocalInput(m.starts_at)} hint={KZ_TZ_LABEL} />
                              <TextField id="move-duration" label="Минут" name="durationMin" type="number" min={15} max={480} required
                                defaultValue={Math.round((new Date(m.ends_at).getTime() - new Date(m.starts_at).getTime()) / 60_000)} />
                              <SubmitButton pendingLabel="Переносим…">Перенести</SubmitButton>
                            </ActionForm>
                          </Dialog>
                          <Dialog title="Пропустить неделю" trigger="Пропустить" triggerClassName="btn btn-danger btn-sm" description="Отменится только эта встреча. Команда получит сообщение.">
                            <ActionForm action={cancelMeetingAction.bind(null, m.id, PATH)} className="grid gap-4" closeOnSuccess>
                              <TextField id="skip-reason" label="Причина" name="reason" maxLength={300} />
                              <SubmitButton className="btn btn-danger" pendingLabel="Отменяем…">Пропустить эту встречу</SubmitButton>
                            </ActionForm>
                          </Dialog>
                        </span>
                      ) : <span className="status status-progress">Идёт сейчас</span>}
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon={CalendarClock} title="Встреч пока нет" text={s ? 'Они появятся в течение минуты.' : 'Включите расписание, чтобы они появились.'} />}
          </section>

          <section aria-labelledby="team">
            <h2 id="team" className="text-lg">Кто участвует</h2>
            <p className="mb-3 mt-1 text-sm text-muted">Список берётся из ролей: CEO, Chief of Staff и действующие Heads.</p>
            <ul className="card row-list overflow-hidden">
              {team.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar name={p.display_name} url={p.avatar_url} size={32} />
                  <span className="min-w-0"><span className="block font-semibold text-ink">{p.display_name}</span><span className="text-sm text-subtle">{p.roles.join('; ')}</span></span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
