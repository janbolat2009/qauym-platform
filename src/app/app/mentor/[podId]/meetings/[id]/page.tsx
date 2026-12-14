import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { attendanceSheet, getEvent } from '@/server/domain/events';
import { attendanceAction, cancelMeetingAction, meetingUrlAction, rescheduleMeetingAction, resourceAction, completeMeetingAction } from '@/app/actions/staff';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Badge, Card, KeyValue, PageHeader, TextField } from '@/components/ui';
import { Notice } from '@/components/staff-ui';
import { formatDateTime, formatTime, toKzLocalInput } from '@/lib/time';

export const metadata: Metadata = { title: 'Встреча · управление' };
export const dynamic = 'force-dynamic';

const STATUSES = [['present', 'Был(а)'], ['absent', 'Отсутствовал(а)'], ['excused', 'Уваж. причина'], ['unmarked', 'Не отмечен']] as const;

export default async function MeetingAdmin({ params }: PageProps<'/app/mentor/[podId]/meetings/[id]'>) {
  const { podId, id } = await params;
  if (!isUuid(podId) || !isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const [{ event: e, resources, canManage }, sheet] = await Promise.all([orNotFound(getEvent(db, actor, id)), orNotFound(attendanceSheet(db, actor, id))]);
  if (!canManage || e.pod_id !== podId) notFound();
  const path = `/app/mentor/${podId}/meetings/${id}`;
  const started = new Date(e.starts_at) <= new Date();
  const cancelled = e.status === 'cancelled';
  const minutes = Math.round((new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime()) / 60000);

  return (
    <>
      <PageHeader title={e.title} back={{ href: `/app/mentor/${podId}?tab=meetings`, label: 'Встречи Pod' }}
        actions={<Link href={`/app/calendar/${id}`} className="btn btn-secondary">Страница встречи</Link>} />
      {cancelled ? <div className="mb-5"><Notice tone="warning">Встреча отменена{e.cancel_reason ? `: ${e.cancel_reason}` : ''}.{e.rescheduled_to ? <> <Link className="link" href={`/app/mentor/${podId}/meetings/${e.rescheduled_to}`}>Открыть новую встречу</Link></> : null}</Notice></div> : null}
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card as="section" aria-labelledby="att">
          <h2 id="att" className="text-lg">Посещаемость</h2>
          <p className="mt-1 text-sm text-muted">Список — участники Pod на момент встречи. «Не отмечен» не превращается в пропуск автоматически.</p>
          {!started ? <p className="mt-4 text-sm">Отметить посещаемость можно после начала встречи ({formatDateTime(e.starts_at)}).</p> : cancelled ? null : sheet.rows.length ? (
            <ActionForm action={attendanceAction.bind(null, id, path)} className="mt-4">
              <ul className="divide-y divide-line">
                {sheet.rows.map((r) => (
                  <li key={r.user_id} className="py-3">
                    <input type="hidden" name="userId" value={r.user_id} />
                    <fieldset>
                      <legend className="text-sm font-semibold">{r.display_name}{r.marked_by ? <span className="font-normal text-xs text-subtle"> · отметил(а) {r.marked_by}</span> : null}</legend>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {STATUSES.map(([v, label]) => (
                          <label key={v} className="chip cursor-pointer has-[:checked]:border-forest has-[:checked]:bg-forest has-[:checked]:text-white">
                            <input type="radio" name={`status-${r.user_id}`} value={v} defaultChecked={r.status === v} className="sr-only" /> {label}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </li>
                ))}
              </ul>
              <SubmitButton pendingLabel="Сохраняем…">Сохранить посещаемость</SubmitButton>
            </ActionForm>
          ) : <p className="mt-3 text-sm text-muted">В Pod не было участников на момент встречи.</p>}
        </Card>

        <div className="grid content-start gap-5">
          <Card>
            <KeyValue items={[['Когда', `${formatDateTime(e.starts_at)}–${formatTime(e.ends_at)}`], ['Статус', cancelled ? 'Отменена' : e.conducted_at?'Проведена':'Запланирована'],['Формат', e.meeting_format==='offline'?'Офлайн · '+e.location:'Онлайн']]} />
            {!cancelled&&started&&!e.conducted_at?<ActionForm action={completeMeetingAction.bind(null,id)} className="mt-3"><SubmitButton>Отметить проведённой</SubmitButton></ActionForm>:null}
            {!cancelled&&e.meeting_format!=='offline' ? (
              <ActionForm action={meetingUrlAction.bind(null, id, path)} className="mt-4 grid gap-2">
                <TextField label="Ссылка на встречу" name="meetingUrl" type="url" defaultValue={e.meeting_url ?? ''} placeholder="https://meet.google.com/…" hint="Только реальные ссылки Meet, Zoom, Teams или Discord." />
                <SubmitButton className="btn btn-secondary btn-sm">Сохранить ссылку</SubmitButton>
              </ActionForm>
            ) : null}
          </Card>
          {!cancelled && !started ? (
            <Card as="section" aria-labelledby="resched">
              <h2 id="resched" className="text-lg">Перенести</h2>
              <ActionForm action={rescheduleMeetingAction.bind(null, id)} className="mt-3 grid gap-3">
                <TextField label="Новое время (Астана)" name="startLocal" type="datetime-local" required defaultValue={toKzLocalInput(e.starts_at)} />
                <TextField label="Длительность, мин" name="durationMin" type="number" min={15} max={480} defaultValue={minutes} required />
                <SubmitButton className="btn btn-secondary">Перенести встречу</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}
          {!cancelled ? (
            <Card as="section" aria-labelledby="cancel">
              <h2 id="cancel" className="text-lg">Отменить</h2>
              <ActionForm action={cancelMeetingAction.bind(null, id, path)} className="mt-3 grid gap-3">
                <TextField label="Причина" name="reason" maxLength={500} />
                <ConfirmSubmit confirmLabel="Да, отменить встречу">Отменить встречу</ConfirmSubmit>
              </ActionForm>
            </Card>
          ) : null}
          <Card as="section" aria-labelledby="res">
            <h2 id="res" className="text-lg">Материалы</h2>
            {resources.length ? <ul className="mt-2 grid gap-1 text-sm">{resources.map((r) => <li key={r.id}><a className="link" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a></li>)}</ul> : null}
            <ActionForm action={resourceAction.bind(null, id, path)} resetOnSuccess className="mt-3 grid gap-3">
              <TextField label="Название" name="title" required maxLength={160} />
              <TextField label="Ссылка" name="url" type="url" required />
              <SubmitButton className="btn btn-secondary btn-sm">Добавить материал</SubmitButton>
            </ActionForm>
          </Card>
          {e.status === 'scheduled' && !e.meeting_url ? <Badge tone="warning">Без ссылки на встречу</Badge> : null}
        </div>
      </div>
    </>
  );
}
