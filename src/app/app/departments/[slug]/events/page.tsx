import Link from 'next/link';
import { CalendarDays, Plus } from 'lucide-react';
import { canPublishGeneralEvents, departmentEvents } from '@/server/domain/departments';
import { cancelDeptEventAction, createDeptEventAction } from '@/app/actions/departments';
import { Checkbox, EmptyState, SelectField, TextArea, TextField } from '@/components/ui';
import { Dialog } from '@/components/client';
import { ActionForm, SubmitButton } from '@/components/forms';
import { formatDateTime, KZ_TZ_LABEL, plural } from '@/lib/time';
import { loadDepartment } from '../data';

export default async function DepartmentEventsPage({ params }: PageProps<'/app/departments/[slug]/events'>) {
  const { slug } = await params;
  const { actor, db, ov } = await loadDepartment(slug);
  const events = await departmentEvents(db, actor, slug);
  const now = new Date();
  const upcoming = events.filter((e) => new Date(e.starts_at) >= now);
  const past = events.filter((e) => new Date(e.starts_at) < now);
  const canCreate = ov.canManage || (slug === 'events' && canPublishGeneralEvents(actor));
  const canPublishAll = slug === 'events' && canPublishGeneralEvents(actor);

  return (
    <div className="grid gap-8">
      {canCreate ? (
        <div className="flex justify-end">
          <Dialog title="Новое мероприятие" wide trigger={<><Plus className="size-4" aria-hidden /> Новое мероприятие</>}>
            <ActionForm action={createDeptEventAction.bind(null, slug)} className="grid gap-4" closeOnSuccess resetOnSuccess>
              <TextField label="Название" name="title" required minLength={2} maxLength={160} />
              <TextArea label="Описание" name="description" maxLength={4000} rows={3} />
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField label="Начало" name="startLocal" type="datetime-local" required hint={KZ_TZ_LABEL} />
                <TextField label="Длительность, минут" name="durationMin" type="number" min={15} max={720} step={5} defaultValue={60} required />
                <SelectField label="Для кого" name="audience" options={[
                  { value: 'department', label: 'Только команда департамента' },
                  ...(canPublishAll ? [{ value: 'all', label: 'Все участники QAUYM' }] : []),
                ]} />
                <SelectField label="Формат" name="format" options={[{ value: 'online', label: 'Онлайн' }, { value: 'offline', label: 'Очно' }]} />
                <TextField label="Место" name="location" maxLength={300} hint="Для очного формата" />
                <TextField label="Ссылка на встречу" name="meetingUrl" type="url" placeholder="https://" hint="Для онлайн-формата" />
                <TextField label="Мест" name="capacity" type="number" min={1} hint="Пусто, если без ограничения" />
              </div>
              <Checkbox name="requiresRegistration" label="Нужна регистрация" />
              <SubmitButton pendingLabel="Создаём">Создать мероприятие</SubmitButton>
            </ActionForm>
          </Dialog>
        </div>
      ) : null}

      <section aria-labelledby="ev-up">
        <h2 id="ev-up" className="mb-3 text-h3">Впереди</h2>
        {upcoming.length ? <EventList rows={upcoming} slug={slug} canCancel={canCreate} /> : (
          <EmptyState icon={CalendarDays} title="Ничего не запланировано" text={canCreate ? 'Создайте мероприятие: команда получит его в календаре.' : undefined} />
        )}
      </section>
      {past.length ? (
        <section aria-labelledby="ev-past">
          <h2 id="ev-past" className="mb-3 text-h3">Прошедшие</h2>
          <EventList rows={past.slice(0, 20)} slug={slug} />
        </section>
      ) : null}
    </div>
  );
}

type EventRow = Awaited<ReturnType<typeof departmentEvents>>[number];
function EventList({ rows, slug, canCancel }: { rows: EventRow[]; slug: string; canCancel?: boolean }) {
  return (
    <ul className="card row-list overflow-hidden">
      {rows.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
          <div className="min-w-0 flex-1">
            <Link href={`/app/calendar/${e.id}`} className="font-semibold text-ink hover:underline">{e.title}</Link>
            <p className="text-sm text-subtle">
              {formatDateTime(e.starts_at)}, {e.meeting_format === 'offline' ? (e.location || 'очно') : 'онлайн'}
              {e.audience === 'all' ? ', для всех' : ''}
            </p>
          </div>
          {e.status === 'cancelled' ? <span className="status status-blocked">Отменено</span> : (
            <span className="tabular text-sm text-muted">{e.going} {plural(e.going, 'участник', 'участника', 'участников')}</span>
          )}
          {canCancel && e.status === 'scheduled' ? (
            <Dialog title="Отменить мероприятие" triggerClassName="btn btn-danger btn-sm" trigger="Отменить" description="Зарегистрированные участники получат уведомление с причиной.">
              <ActionForm action={cancelDeptEventAction.bind(null, slug, e.id)} className="grid gap-4" closeOnSuccess>
                <TextField label="Причина" name="reason" required minLength={3} maxLength={300} />
                <SubmitButton className="btn btn-danger" pendingLabel="Отменяем">Отменить мероприятие</SubmitButton>
              </ActionForm>
            </Dialog>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
