import { UserPlus, Users } from 'lucide-react';
import { departmentTeam, memberCandidates } from '@/server/domain/departments';
import { addMemberAction, removeMemberAction } from '@/app/actions/departments';
import { Avatar, EmptyState, SelectField, TextField } from '@/components/ui';
import { Dialog } from '@/components/client';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { DEPT_ROLE_LABELS, type DeptRole } from '@/server/authz';
import { formatDate, plural } from '@/lib/time';
import { loadDepartment } from '../data';

export default async function TeamPage({ params }: PageProps<'/app/departments/[slug]/team'>) {
  const { slug } = await params;
  const { actor, db, ov } = await loadDepartment(slug);
  const [team, candidates] = await Promise.all([
    departmentTeam(db, actor, slug),
    ov.canManage ? memberCandidates(db, actor, slug) : Promise.resolve([]),
  ]);
  const roleOptions = [{ value: 'staff', label: 'Member (сотрудник)' }, ...(ov.canAppointHead ? [{ value: 'head', label: 'Head (руководитель)' }] : [])];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{team.length} {plural(team.length, 'человек', 'человека', 'человек')} в команде</p>
        {ov.canManage ? (
          <Dialog title="Добавить в команду" trigger={<><UserPlus className="size-4" aria-hidden /> Добавить</>}
            description={ov.canAppointHead ? 'Назначение нового Head переведёт прежнего в сотрудники.' : 'Head добавляет сотрудников. Нового Head назначают CEO или администратор платформы.'}>
            {candidates.length ? (
              <ActionForm action={addMemberAction.bind(null, slug)} className="grid gap-4" closeOnSuccess>
                <SelectField label="Человек" name="userId" required options={[{ value: '', label: 'Выберите' }, ...candidates.map((c) => ({ value: c.id, label: c.headline ? `${c.display_name}, ${c.headline}` : c.display_name }))]} />
                <SelectField label="Роль" name="role" options={roleOptions} />
                <TextField label="Должность" name="title" maxLength={120} placeholder="Например, SMM-менеджер" hint="Необязательно" />
                <SubmitButton pendingLabel="Добавляем">Добавить в команду</SubmitButton>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted">Все, кто прошёл регистрацию, уже в команде. Чтобы добавить нового человека, отправьте приглашение в разделе «Приглашения».</p>
            )}
          </Dialog>
        ) : null}
      </div>

      {team.length ? (
        <ul className="card row-list overflow-hidden">
          {team.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
              <Avatar name={m.display_name} url={m.avatar_url} size={40} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <a href={`/app/people/${m.user_id}`} className="font-semibold text-ink hover:underline">{m.display_name}</a>
                  <span className={m.role === 'head' ? 'text-sm font-semibold text-forest' : 'text-sm text-subtle'}>{DEPT_ROLE_LABELS[m.role as DeptRole]}</span>
                </p>
                <p className="truncate text-sm text-muted">{m.title || m.headline || 'Должность не указана'}</p>
              </div>
              <div className="text-right text-sm">
                <p className="tabular font-semibold text-ink">{m.open_tasks} {plural(m.open_tasks, 'задача', 'задачи', 'задач')}</p>
                <p className="text-xs text-subtle">в команде с {formatDate(m.started_at)}</p>
              </div>
              {ov.canManage && m.user_id !== actor.id && (m.role !== 'head' || ov.canAppointHead) ? (
                <ActionForm action={removeMemberAction.bind(null, slug, m.id)}>
                  <ConfirmSubmit confirmLabel="Вывести">Вывести</ConfirmSubmit>
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Users} title="В команде пока никого"
          text={ov.canManage ? 'Добавьте первых сотрудников кнопкой выше.' : 'Head или администратор добавит участников.'} />
      )}
    </div>
  );
}
