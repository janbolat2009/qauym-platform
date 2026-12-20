import type { Metadata } from 'next';
import Link from 'next/link';
import clsx from 'clsx';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { canOpenOrg, orgShow } from '@/server/nav';
import { attentionTasks, orgOverview } from '@/server/domain/organization';
import { listDepartments, TASK_STATUS } from '@/server/domain/departments';
import { OrgTabs } from '@/components/ops-tabs';
import { Avatar, EmptyState, PageHeader, Section, Stat, Status } from '@/components/ui';
import { formatDate, kzDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Организация' };

export default async function OrgPage() {
  const { actor, db } = await staffCtx(canOpenOrg);
  const [m, depts, attention] = await Promise.all([orgOverview(db, actor), listDepartments(db, actor), attentionTasks(db, actor)]);
  const today = kzDayKey();
  return (
    <div>
      <PageHeader title="Организация" description="Состояние команд QAUYM по данным платформы: задачи, проекты, люди, мероприятия." />
      <OrgTabs show={orgShow(actor)} />

      <section aria-label="Показатели организации" className="card mb-8 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 [&>*]:p-5">
        <Stat label="Людей" value={m.people} hint={`${m.active_7d} заходили за неделю`} />
        <Stat label="Открыто задач" value={m.open_tasks} />
        <Stat label="Просрочено" value={m.overdue_tasks} tone={m.overdue_tasks ? 'alert' : undefined} />
        <Stat label="Готово за 7 дней" value={m.done_7d} />
        <Stat label="Проекты в работе" value={m.active_projects} />
        <Stat label="Мероприятий за 30 дней" value={m.events_30d} />
        <Stat label="Программ открыто" value={m.programs_live} />
        <Stat label="Заявок ждут" value={m.applications_pending} />
      </section>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Section title="Департаменты">
          <ul className="card row-list overflow-hidden">
            {depts.map((d) => (
              <li key={d.id}>
                <Link href={`/app/departments/${d.slug}`} className="row-link">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">{d.name}</span>
                    <span className="flex items-center gap-1.5 text-sm text-subtle">
                      {d.head_name ? <><Avatar name={d.head_name} url={d.head_avatar} size={18} />{d.head_name}</> : <span className="text-warning">Head не назначен</span>}
                    </span>
                  </span>
                  <span className="tabular grid grid-cols-3 gap-5 text-right text-sm">
                    <span><b className="block font-display text-base text-ink">{d.members}</b><span className="text-xs text-subtle">людей</span></span>
                    <span><b className="block font-display text-base text-ink">{d.open_tasks ?? '—'}</b><span className="text-xs text-subtle">задач</span></span>
                    <span><b className={clsx('block font-display text-base', d.overdue_tasks ? 'text-danger' : 'text-ink')}>{d.overdue_tasks ?? '—'}</b><span className="text-xs text-subtle">просроч.</span></span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Требует внимания">
          {attention.length ? (
            <ul className="card row-list overflow-hidden">
              {attention.map((t) => {
                const due = t.due_date ? String(t.due_date).slice(0, 10) : null;
                return (
                  <li key={t.id}>
                    <Link href={`/app/tasks/${t.id}`} className="row-link !items-start">
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-ink">{t.title}</span>
                        <span className="text-sm text-subtle">{t.dept_name ?? 'Между отделами'}{t.assignee ? `, ${t.assignee}` : ', без исполнителя'}</span>
                      </span>
                      <span className="grid justify-items-end gap-1">
                        <Status value={t.status} label={TASK_STATUS[t.status as 'todo']} />
                        {due ? <span className={clsx('text-xs', due < today ? 'font-semibold text-danger' : 'text-subtle')}>до {formatDate(due)}</span> : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={AlertTriangle} title="Ничего не горит" text="Просроченные, срочные и заблокированные задачи всех департаментов появятся здесь." />
          )}
        </Section>
      </div>
    </div>
  );
}
