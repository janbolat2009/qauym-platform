import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Inbox } from 'lucide-react';
import { isUuid, orNotFound, pageCtx } from '@/server/page';
import { can } from '@/server/authz';
import { APPLICATION_STATUS, getProgram, PROGRAM_STATUS } from '@/server/domain/programs';
import { applyAction, decideAction, updateProgramAction, withdrawAction } from '@/app/actions/programs';
import { Dialog } from '@/components/client';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { ProgramFields } from '@/components/program-fields';
import { Avatar, EmptyState, KeyValue, PageHeader, TextArea, TextField } from '@/components/ui';
import { formatDateTime, formatDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Программа' };

export default async function ProgramPage({ params }: PageProps<'/app/programs/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { program: p, mine, applications, pods, canManage } = await orNotFound(getProgram(db, actor, id));
  const open = p.accepts_applications && (p.status === 'open' || p.status === 'active');
  const full = p.capacity && p.accepted >= p.capacity;
  const review = can(actor, 'applications.review');

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={p.title} back={{ href: '/app/programs', label: 'Программы' }} eyebrow={PROGRAM_STATUS[p.status as 'open']}
        description={p.summary || undefined}
        actions={canManage ? (
          <Dialog title="Изменить программу" wide triggerClassName="btn btn-secondary" trigger="Изменить">
            <ActionForm action={updateProgramAction.bind(null, id)} className="grid gap-4" closeOnSuccess>
              <ProgramFields v={p} />
              <SubmitButton pendingLabel="Сохраняем">Сохранить</SubmitButton>
            </ActionForm>
          </Dialog>
        ) : undefined} />
      {p.cover_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.cover_url} alt="" className="mb-8 aspect-[16/6] w-full rounded-[var(--radius-card)] object-cover" />
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-8">
          <section aria-labelledby="about" className="card card-pad">
            <h2 id="about" className="text-h3">О программе</h2>
            <p className="prose-plain mt-2 text-[0.95rem] text-muted">{p.description || 'Подробное описание появится позже.'}</p>
          </section>

          {canManage || review || can(actor, 'programs.view_all') ? (
            <section aria-labelledby="apps">
              <h2 id="apps" className="mb-3 text-h3">Заявки{p.pending ? ` (ждут решения: ${p.pending})` : ''}</h2>
              {applications.length ? (
                <ul className="card row-list overflow-hidden">
                  {applications.map((ap) => (
                    <li key={ap.id} className="grid gap-3 px-4 py-4">
                      <div className="flex items-center gap-3">
                        <Avatar name={ap.display_name} url={ap.avatar_url} size={32} />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-ink">{ap.display_name}</p>
                          <p className="text-xs text-subtle">{formatDateTime(ap.created_at)}, {APPLICATION_STATUS[ap.status as 'submitted'].toLowerCase()}{ap.reviewer ? `, решение: ${ap.reviewer}` : ''}</p>
                        </div>
                      </div>
                      <p className="prose-plain text-sm text-muted">{ap.motivation}</p>
                      {ap.decision_note ? <p className="text-sm text-subtle">Комментарий: {ap.decision_note}</p> : null}
                      {review && ap.status === 'submitted' ? (
                        <ActionForm action={decideAction.bind(null, ap.id, id)} className="flex flex-wrap items-end gap-2">
                          <TextField label="Комментарий" name="note" maxLength={1000} className="min-w-56 flex-1" />
                          <SubmitButton name="decision" value="accepted" className="btn btn-primary">Принять</SubmitButton>
                          <SubmitButton name="decision" value="rejected" className="btn btn-danger">Отклонить</SubmitButton>
                        </ActionForm>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : <EmptyState icon={Inbox} title="Заявок пока нет" text={p.accepts_applications ? 'Заявки появятся здесь, когда участники их отправят.' : 'Включите приём заявок в настройках программы.'} />}
            </section>
          ) : null}
        </div>

        <aside className="grid content-start gap-6">
          <section aria-label="Детали" className="card card-pad">
            <KeyValue items={[
              ['Даты', p.starts_on ? `${formatDayKey(p.starts_on)}${p.ends_on ? ` по ${formatDayKey(p.ends_on)}` : ''}` : 'Уточняются'],
              ['Экзамен', p.exam ?? 'Любой'],
              ['Мест', p.capacity ? `${p.accepted} из ${p.capacity} занято` : 'Без ограничения'],
              ['Группы', pods.length ? pods.map((g) => `${g.exam} Pod ${g.number}`).join(', ') : 'Ещё не сформированы'],
            ]} />
          </section>
          <section aria-labelledby="apply" className="card card-pad">
            <h2 id="apply" className="text-h3">Участие</h2>
            {mine && mine.status !== 'withdrawn' ? (
              <div className="mt-2 grid gap-3">
                <p className="text-sm">Ваша заявка: <b>{APPLICATION_STATUS[mine.status as 'submitted'].toLowerCase()}</b></p>
                {mine.decision_note ? <p className="text-sm text-muted">{mine.decision_note}</p> : null}
                {mine.status === 'submitted' ? (
                  <ActionForm action={withdrawAction.bind(null, mine.id, id)}>
                    <ConfirmSubmit confirmLabel="Отозвать заявку">Отозвать заявку</ConfirmSubmit>
                  </ActionForm>
                ) : null}
              </div>
            ) : open && !full ? (
              <ActionForm action={applyAction.bind(null, id)} className="mt-3 grid gap-3">
                <TextArea label="Почему вы хотите участвовать" name="motivation" required minLength={20} maxLength={2000} rows={5} hint="От 20 символов. Заявку читают организаторы программы." />
                <SubmitButton pendingLabel="Отправляем">Подать заявку</SubmitButton>
              </ActionForm>
            ) : (
              <p className="mt-2 text-sm text-muted">{full ? 'Все места заняты.' : 'Сейчас набор закрыт.'}</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
