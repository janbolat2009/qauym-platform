import { SelectField, TextArea, TextField } from './ui';
import { TASK_PRIORITY } from '@/server/domain/departments';

/** Shared fields for creating and editing a task. Assignees and projects come from the department, never typed in. */
export function TaskFields({ members, projects, values, personal }: {
  members: { id: string; display_name: string }[];
  /** A task for yourself: no assignee choice, it is always you. */
  personal?: boolean;
  projects?: { id: string; title: string }[];
  values?: { title?: string; description?: string; assigneeId?: string | null; projectId?: string | null; dueDate?: string | null; priority?: string };
}) {
  return (
    <>
      <TextField label="Название" name="title" required minLength={2} maxLength={160} defaultValue={values?.title} />
      <TextArea label="Описание" name="description" maxLength={4000} rows={4} defaultValue={values?.description} hint="Что нужно сделать и как понять, что готово" />
      <div className="grid gap-4 sm:grid-cols-2">
        {personal ? null : (
          <SelectField label="Исполнитель" name="assigneeId" defaultValue={values?.assigneeId ?? ''}
            options={[{ value: '', label: 'Не назначен' }, ...members.map((m) => ({ value: m.id, label: m.display_name }))]} />
        )}
        <SelectField label="Приоритет" name="priority" defaultValue={values?.priority ?? 'normal'}
          options={Object.entries(TASK_PRIORITY).map(([value, label]) => ({ value, label }))} />
        <TextField label="Срок" name="dueDate" type="date" defaultValue={values?.dueDate ?? ''} />
        {projects ? (
          <SelectField label="Проект" name="projectId" defaultValue={values?.projectId ?? ''}
            options={[{ value: '', label: 'Без проекта' }, ...projects.map((p) => ({ value: p.id, label: p.title }))]} />
        ) : null}
      </div>
    </>
  );
}
