import { Checkbox, SelectField, TextArea, TextField } from './ui';
import { PROGRAM_STATUS } from '@/server/domain/programs';
import { EXAMS } from '@/server/authz';

export function ProgramFields({ v }: { v?: Record<string, unknown> }) {
  const s = (k: string) => (v?.[k] == null ? '' : String(v[k]));
  return (
    <>
      <TextField label="Название" name="title" required minLength={2} maxLength={160} defaultValue={s('title')} />
      <TextField label="Кратко" name="summary" maxLength={300} defaultValue={s('summary')} hint="Одна строка для списка программ" />
      <TextArea label="Описание" name="description" maxLength={8000} rows={6} defaultValue={s('description')} hint="Для кого программа, что будет, что нужно от участника" />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Экзамен" name="exam" defaultValue={s('exam')} options={[{ value: '', label: 'Не привязана к экзамену' }, ...EXAMS.map((e) => ({ value: e, label: e }))]} />
        <SelectField label="Статус" name="status" defaultValue={s('status') || 'draft'} options={Object.entries(PROGRAM_STATUS).map(([value, label]) => ({ value, label }))} />
        <TextField label="Начало" name="startsOn" type="date" defaultValue={s('starts_on')} />
        <TextField label="Окончание" name="endsOn" type="date" defaultValue={s('ends_on')} />
        <TextField label="Мест" name="capacity" type="number" min={1} defaultValue={s('capacity')} hint="Пусто, если без ограничения" />
      </div>
      <Checkbox name="acceptsApplications" label="Принимать заявки" defaultChecked={Boolean(v?.accepts_applications)} />
    </>
  );
}
