import Link from 'next/link';
import type { Metadata } from 'next';
import { staffCtx } from '@/server/page';
import { can, EXAMS } from '@/server/authz';
import { orgShow } from '@/server/nav';
import { eventRegistrations } from '@/server/domain/org';
import { KIND_LABELS, type EventKind } from '@/server/domain/events';
import { cancelMeetingAction, createMeetingAction } from '@/app/actions/staff';
import { OrgTabs } from '@/components/ops-tabs';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Badge, Card, Checkbox, PageHeader, SelectField, TextArea, TextField } from '@/components/ui';
import { formatDateTime, fromNow, toKzLocalInput } from '@/lib/time';

export const metadata: Metadata = { title: 'События' };
export const dynamic = 'force-dynamic';

export default async function EventsAdmin() {
  const { actor, db } = await staffCtx((a) => can(a, 'events.general.manage'));
  const events = await db.query(
    `select e.*, (select count(*)::int from event_registrations r where r.event_id=e.id and r.status='going') as going
       from events e where e.pod_id is null and e.starts_at > now() - interval '30 days' order by e.starts_at desc limit 40`);
  const regs = new Map(await Promise.all(events.filter((e) => e.requires_registration && e.going > 0).slice(0, 10)
    .map(async (e) => [e.id, await eventRegistrations(db, actor, e.id)] as const)));
  const start = toKzLocalInput(fromNow(2 * 86400_000)).slice(0, 11) + '18:00';
  return (
    <>
      <PageHeader title="События и вебинары" description="Общие события для всех участников или одного экзамена. Ссылку на встречу вставляет организатор — платформа ссылки не создаёт." back={{ href: '/app/org', label: 'Организация' }} />
      <OrgTabs show={orgShow(actor)} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
        <Card as="section" aria-labelledby="new" className="self-start">
          <h2 id="new" className="text-lg">Новое событие</h2>
          <ActionForm action={createMeetingAction.bind(null, null)} resetOnSuccess className="mt-3 grid gap-3">
            <TextField label="Название" name="title" required maxLength={160} />
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField label="Тип" name="kind" options={[{ value: 'webinar', label: 'Вебинар' }, { value: 'general', label: 'Общее событие' }]} />
              <SelectField label="Кому" name="audience" options={[{ value: 'all', label: 'Всем' }, { value: 'exam', label: 'Одному экзамену' }]} />
            </div>
            <SelectField label="Экзамен (если выбран экзамен)" name="exam" options={[{ value: '', label: '—' }, ...EXAMS.map((e) => ({ value: e, label: e }))]} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Начало (Астана)" name="startLocal" type="datetime-local" required defaultValue={start} />
              <TextField label="Длительность, мин" name="durationMin" type="number" min={15} max={480} required defaultValue={60} />
            </div>
            <TextField label="Ссылка на встречу (необязательно)" name="meetingUrl" type="url" placeholder="https://meet.google.com/…" hint="Можно добавить позже на странице события." />
            <TextArea label="Описание" name="description" rows={3} maxLength={4000} />
            <Checkbox name="requiresRegistration" label="Нужна регистрация" />
            <SubmitButton>Создать событие</SubmitButton>
          </ActionForm>
        </Card>
        <section aria-labelledby="list">
          <h2 id="list" className="mb-3 text-lg">События за 30 дней и будущие</h2>
          <ul className="grid gap-3">
            {events.map((e) => (
              <li key={e.id} className="card card-pad">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/app/calendar/${e.id}`} className="font-semibold hover:text-forest">{e.title}</Link>
                  <span className="flex gap-2">{e.status === 'cancelled' ? <Badge tone="danger">Отменено</Badge> : null}<Badge tone="neutral">{KIND_LABELS[e.kind as EventKind]}{e.audience === 'exam' ? ` · ${e.exam}` : ''}</Badge></span>
                </div>
                <p className="mt-1 text-sm text-muted">{formatDateTime(e.starts_at)} · {e.meeting_url ? 'ссылка есть' : 'ссылки пока нет'}{e.requires_registration ? ` · идут: ${e.going}` : ''}</p>
                {regs.get(e.id)?.length ? (
                  <details className="mt-2 text-sm"><summary className="cursor-pointer text-forest">Список регистраций</summary>
                    <ul className="mt-2 grid gap-1">{regs.get(e.id)!.map((r, i) => <li key={i}>{r.display_name} — {r.status === 'going' ? 'придёт' : 'не придёт'}</li>)}</ul>
                  </details>
                ) : null}
                {e.status === 'scheduled' && new Date(e.starts_at) > new Date() ? (
                  <ActionForm action={cancelMeetingAction.bind(null, e.id, '/app/org/events')} className="mt-3 flex flex-wrap items-end gap-2">
                    <TextField label="Причина отмены" name="reason" required maxLength={300} />
                    <ConfirmSubmit confirmLabel="Отменить событие">Отменить</ConfirmSubmit>
                  </ActionForm>
                ) : null}
              </li>
            ))}
            {!events.length ? <li className="text-sm text-muted">Событий пока нет.</li> : null}
          </ul>
        </section>
      </div>
    </>
  );
}
