import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { staffCtx, orNotFound } from '@/server/page';
import { can, deptRole, type DeptSlug } from '@/server/authz';
import { canOpenOrg, orgShow } from '@/server/nav';
import { departmentDetail, TASK_STATUS } from '@/server/domain/org';
import { searchPeople } from '@/server/domain/pods';
import { createTaskAction, deptMemberAction, removeDeptMemberAction } from '@/app/actions/staff';
import { OrgTabs } from '@/components/ops-tabs';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Badge, Card, EmptyState, PageHeader, SelectField, TextArea, TextField } from '@/components/ui';
import { formatDayKey, kzDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Отдел' };
export const dynamic = 'force-dynamic';

const SLUGS: DeptSlug[] = ['media', 'hr', 'events', 'mentorship', 'program_operations'];

export default async function DepartmentPage({ params }: PageProps<'/app/org/departments/[slug]'>) {
  const { slug } = await params;
  if (!SLUGS.includes(slug as DeptSlug)) notFound();
  const { actor, db } = await staffCtx(canOpenOrg);
  const { department: d, members, tasks, canManage } = await orNotFound(departmentDetail(db, actor, slug as DeptSlug));
  const assignRoles = can(actor, 'org.roles.assign');
  const isHead = deptRole(actor, slug as DeptSlug) === 'head';
  const canEditMembers = assignRoles || isHead;
  const people = canEditMembers ? await searchPeople(db, '', 300) : [];
  const today = kzDayKey();
  return (
    <>
      <PageHeader title={d.name} description={d.description} back={{ href: '/app/org', label: 'Организация' }} />
      <OrgTabs show={orgShow(actor)} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.5fr]">
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="team">
            <h2 id="team" className="text-lg">Состав</h2>
            <ul className="mt-3 divide-y divide-line">
              {members.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <span><span className="font-medium">{m.display_name}</span><span className="block text-xs text-subtle">{m.role === 'head' ? 'Руководитель' : 'Сотрудник'}{m.title ? ` · ${m.title}` : ''}</span></span>
                  {(assignRoles || (isHead && m.role === 'staff')) && m.user_id !== actor.id ? (
                    <ActionForm action={removeDeptMemberAction.bind(null, slug, m.id)}><ConfirmSubmit className="btn btn-ghost btn-sm" confirmLabel="Вывести">Вывести</ConfirmSubmit></ActionForm>
                  ) : null}
                </li>
              ))}
              {!members.length ? <li className="py-2 text-sm text-muted">В отделе пока никого нет.</li> : null}
            </ul>
            {canEditMembers ? (
              <ActionForm action={deptMemberAction.bind(null, slug)} resetOnSuccess className="mt-4 grid gap-3 border-t border-line pt-4">
                <SelectField label="Добавить человека" name="userId" required options={[{ value: '', label: '— выберите —' }, ...people.map((p) => ({ value: p.id, label: p.display_name }))]} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <SelectField label="Роль" name="role" options={assignRoles ? [{ value: 'staff', label: 'Сотрудник' }, { value: 'head', label: 'Руководитель' }] : [{ value: 'staff', label: 'Сотрудник' }]} />
                  <TextField label="Должность" name="title" maxLength={80} />
                </div>
                <SubmitButton className="btn btn-secondary">Добавить в отдел</SubmitButton>
              </ActionForm>
            ) : null}
          </Card>
          {canManage ? (
            <Card as="section" aria-labelledby="new-task">
              <h2 id="new-task" className="text-lg">Новая задача отдела</h2>
              <ActionForm action={createTaskAction} className="mt-3 grid gap-3">
                <input type="hidden" name="departmentSlug" value={slug} />
                <TextField label="Задача" name="title" required maxLength={160} />
                <TextArea label="Описание" name="description" rows={3} maxLength={4000} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <SelectField label="Исполнитель" name="assigneeId" options={[{ value: '', label: 'Не назначен' }, ...members.map((m) => ({ value: m.user_id, label: m.display_name }))]} />
                  <TextField label="Срок" name="dueDate" type="date" />
                </div>
                <SubmitButton>Создать задачу</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}
        </div>
        <Card as="section" aria-labelledby="tasks" className="!p-0 overflow-hidden">
          <h2 id="tasks" className="px-5 pt-5 text-lg">Задачи</h2>
          {tasks.length ? (
            <ul className="mt-2 divide-y divide-line">
              {tasks.map((t) => {
                const overdue = t.status !== 'done' && t.due_date && t.due_date < today;
                return (
                  <li key={t.id}><Link href={`/app/org/tasks/${t.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-mist-soft/50">
                    <span className="min-w-0"><span className={`block truncate font-medium ${t.status === 'done' ? 'text-subtle line-through' : ''}`}>{t.title}</span><span className="text-xs text-subtle">{t.assignee ?? 'без исполнителя'}{t.due_date ? ` · до ${formatDayKey(t.due_date)}` : ''}</span></span>
                    <Badge tone={overdue || t.status === 'blocked' ? 'danger' : t.status === 'done' ? 'success' : t.status === 'in_progress' ? 'brand' : 'neutral'}>{overdue ? 'Просрочено' : TASK_STATUS[t.status]}</Badge>
                  </Link></li>
                );
              })}
            </ul>
          ) : <EmptyState className="m-5" title="Задач пока нет" />}
        </Card>
      </div>
    </>
  );
}
