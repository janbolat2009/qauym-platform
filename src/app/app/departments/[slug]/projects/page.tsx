import { FolderKanban, Plus } from 'lucide-react';
import { departmentProjects, departmentTeam, PROJECT_STATUS } from '@/server/domain/departments';
import { createProjectAction, deleteProjectAction, projectStatusAction } from '@/app/actions/departments';
import { Avatar, EmptyState, ProgressBar, SelectField, Status, TextArea, TextField } from '@/components/ui';
import { Dialog } from '@/components/client';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { formatDate } from '@/lib/time';
import { loadDepartment } from '../data';

const statusOptions = Object.entries(PROJECT_STATUS).map(([value, label]) => ({ value, label }));

export default async function ProjectsPage({ params }: PageProps<'/app/departments/[slug]/projects'>) {
  const { slug } = await params;
  const { actor, db, ov } = await loadDepartment(slug);
  const [projects, team] = await Promise.all([
    departmentProjects(db, actor, slug),
    ov.canManageTasks ? departmentTeam(db, actor, slug) : Promise.resolve([]),
  ]);

  return (
    <div>
      {ov.canManageTasks ? (
        <div className="mb-4 flex justify-end">
          <Dialog title="Новый проект" wide trigger={<><Plus className="size-4" aria-hidden /> Новый проект</>}>
            <ActionForm action={createProjectAction.bind(null, slug)} className="grid gap-4" closeOnSuccess resetOnSuccess>
              <TextField label="Название" name="title" required minLength={2} maxLength={160} />
              <TextArea label="Цель и результат" name="description" maxLength={4000} rows={4} />
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField label="Руководитель проекта" name="leadId" options={[{ value: '', label: 'Не назначен' }, ...team.map((m) => ({ value: m.user_id, label: m.display_name }))]} />
                <SelectField label="Статус" name="status" options={statusOptions} defaultValue="planned" />
                <TextField label="Начало" name="startsOn" type="date" />
                <TextField label="Срок" name="dueOn" type="date" />
              </div>
              <SubmitButton pendingLabel="Создаём">Создать проект</SubmitButton>
            </ActionForm>
          </Dialog>
        </div>
      ) : null}

      {projects.length ? (
        <ul className="grid gap-4 lg:grid-cols-2">
          {projects.map((p) => (
            <li key={p.id} className="card card-pad flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-ink">{p.title}</h3>
                  <p className="mt-1"><Status value={p.status} label={PROJECT_STATUS[p.status as 'active']} /></p>
                </div>
                {p.lead_name ? <span className="flex shrink-0 items-center gap-2 text-sm text-muted"><Avatar name={p.lead_name} url={p.lead_avatar} size={26} /> {p.lead_name}</span> : null}
              </div>
              {p.description ? <p className="prose-plain line-clamp-3 text-sm text-muted">{p.description}</p> : null}
              <div>
                <div className="mb-1.5 flex justify-between text-sm">
                  <span className="text-subtle">Задачи</span>
                  <span className="tabular font-semibold text-ink">{p.tasks_done} из {p.tasks_total}</span>
                </div>
                <ProgressBar value={p.tasks_done} max={p.tasks_total} label={`Выполнено задач проекта «${p.title}»`} />
              </div>
              <p className="text-sm text-subtle">
                {p.starts_on ? `С ${formatDate(p.starts_on)}` : 'Дата начала не указана'}{p.due_on ? `, срок ${formatDate(p.due_on)}` : ''}
              </p>
              {ov.canManageTasks ? (
                <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
                  <ActionForm action={projectStatusAction.bind(null, slug, p.id)} className="flex items-end gap-2">
                    <SelectField label="Статус" name="status" options={statusOptions} defaultValue={p.status} id={`ps-${p.id}`} className="w-44" />
                    <SubmitButton className="btn btn-secondary">Сохранить</SubmitButton>
                  </ActionForm>
                  <ActionForm action={deleteProjectAction.bind(null, slug, p.id)}>
                    <ConfirmSubmit confirmLabel="Удалить проект">Удалить</ConfirmSubmit>
                  </ActionForm>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={FolderKanban} title="Проектов пока нет"
          text={ov.canManageTasks ? 'Проект объединяет задачи с общей целью и сроком. Создайте первый.' : 'Когда руководство запустит проект, он появится здесь.'} />
      )}
    </div>
  );
}
