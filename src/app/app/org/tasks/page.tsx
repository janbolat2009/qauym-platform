import Link from 'next/link';
import type { Metadata } from 'next';
import { staffCtx } from '@/server/page';
import { can } from '@/server/authz';
import { orgShow } from '@/server/nav';
import { crossTasks, myTasks, TASK_STATUS } from '@/server/domain/org';
import { searchPeople } from '@/server/domain/pods';
import { createTaskAction } from '@/app/actions/staff';
import { OrgTabs } from '@/components/ops-tabs';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Badge, Card, EmptyState, PageHeader, SelectField, TextArea, TextField } from '@/components/ui';
import { formatDayKey, kzDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Задачи' };
export const dynamic = 'force-dynamic';

const DEPTS = [['media', 'Media'], ['hr', 'HR'], ['events', 'Events'], ['mentorship', 'Mentorship'], ['program_operations', 'Program Operations']] as const;

type TaskRow = { id: string; title: string; status: string; due_date: string | null; dept_name: string | null; assignee?: string | null };

function TaskList({ items, today }: { items: TaskRow[]; today: string }) {
  if (!items.length) return <p className="px-5 pb-5 text-sm text-muted">Нет открытых задач.</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((t) => {
        const overdue = Boolean(t.due_date && t.due_date < today);
        return (
          <li key={t.id}><Link href={`/app/org/tasks/${t.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-mist-soft/50">
            <span className="min-w-0"><span className="block truncate font-medium">{t.title}</span><span className="text-xs text-subtle">{t.dept_name ?? 'Межотдельная'}{t.assignee ? ` · ${t.assignee}` : ''}{t.due_date ? ` · до ${formatDayKey(t.due_date)}` : ''}</span></span>
            <Badge tone={overdue || t.status === 'blocked' ? 'danger' : 'neutral'}>{overdue ? 'Просрочено' : TASK_STATUS[t.status]}</Badge>
          </Link></li>
        );
      })}
    </ul>
  );
}

export default async function TasksPage() {
  const { actor, db } = await staffCtx((a) => orgShow(a).tasks);
  const cross = can(actor, 'org.tasks.cross_department');
  const headOf: string[] = actor.departments.filter((d) => d.role === 'head').map((d) => d.slug);
  const deptOptions = [
    ...(cross ? [{ value: '', label: 'Межотдельная задача' }] : []),
    ...DEPTS.filter(([s]) => cross || headOf.includes(s)).map(([value, label]) => ({ value, label })),
  ];
  const [mine, all, people] = await Promise.all([
    myTasks(db, actor),
    can(actor, 'org.overview') ? crossTasks(db, actor) : Promise.resolve([]),
    deptOptions.length ? searchPeople(db, '', 300) : Promise.resolve([]),
  ]);
  const today = kzDayKey();
  return (
    <>
      <PageHeader title="Задачи" back={{ href: '/app/org', label: 'Организация' }} />
      <OrgTabs show={orgShow(actor)} />
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="mine" className="!p-0 overflow-hidden"><h2 id="mine" className="px-5 py-4 text-lg">Назначены мне</h2><TaskList items={mine as TaskRow[]} today={today} /></Card>
          {all.length ? <Card as="section" aria-labelledby="all" className="!p-0 overflow-hidden"><h2 id="all" className="px-5 py-4 text-lg">Все открытые</h2><TaskList items={all as TaskRow[]} today={today} /></Card> : null}
        </div>
        {deptOptions.length ? (
          <Card as="section" aria-labelledby="new" className="self-start">
            <h2 id="new" className="text-lg">Новая задача</h2>
            <ActionForm action={createTaskAction} className="mt-3 grid gap-3">
              <SelectField label="Отдел" name="departmentSlug" options={deptOptions} />
              <TextField label="Задача" name="title" required maxLength={160} />
              <TextArea label="Описание" name="description" rows={3} maxLength={4000} />
              <SelectField label="Исполнитель" name="assigneeId" options={[{ value: '', label: 'Не назначен' }, ...people.map((p) => ({ value: p.id, label: p.display_name }))]} />
              <TextField label="Срок" name="dueDate" type="date" />
              <SubmitButton>Создать</SubmitButton>
            </ActionForm>
          </Card>
        ) : <EmptyState title="Создавать задачи могут руководители отделов" />}
      </div>
    </>
  );
}
