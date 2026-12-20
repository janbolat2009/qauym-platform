import Link from 'next/link';
import clsx from 'clsx';
import { CalendarDays, ListChecks, Megaphone } from 'lucide-react';
import { departmentAnnouncements, departmentEvents, departmentTasks, TASK_PRIORITY, TASK_STATUS } from '@/server/domain/departments';
import { Avatar, EmptyState, Section, Stat, Status } from '@/components/ui';
import { formatDate, formatDateTime, kzDayKey } from '@/lib/time';
import { loadDepartment } from './data';

export default async function DepartmentOverviewPage({ params }: PageProps<'/app/departments/[slug]'>) {
  const { slug } = await params;
  const { actor, db, ov } = await loadDepartment(slug);
  const base = `/app/departments/${slug}`;
  const [tasks, events, posts] = await Promise.all([
    departmentTasks(db, actor, slug),
    departmentEvents(db, actor, slug),
    departmentAnnouncements(db, actor, slug),
  ]);
  const today = kzDayKey();
  const open = tasks.filter((t) => t.status !== 'done');
  const attention = open
    .filter((t) => t.status === 'blocked' || t.priority === 'urgent' || (t.due_date && String(t.due_date).slice(0, 10) < today))
    .slice(0, 6);
  const mine = open.filter((t) => t.assignee_id === actor.id).slice(0, 6);
  const upcoming = events.filter((e) => e.status === 'scheduled' && new Date(e.starts_at) > new Date()).slice(0, 3);
  const s = ov.stats;

  return (
    <div className="grid gap-8">
      <section aria-label="Показатели департамента" className="card grid grid-cols-2 divide-line sm:grid-cols-3 lg:grid-cols-6 lg:divide-x [&>*]:p-5">
        <Stat label="В команде" value={s.members} />
        <Stat label="Открытые задачи" value={s.open_tasks} />
        <Stat label="Просрочено" value={s.overdue_tasks} tone={s.overdue_tasks ? 'alert' : undefined} />
        <Stat label="Готово за 30 дней" value={s.done_30d} />
        <Stat label="Активные проекты" value={s.active_projects} />
        <Stat label="Впереди мероприятий" value={s.upcoming_events} />
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-8">
          <Section title="Требует внимания" action={<Link href={`${base}/tasks`} className="link text-sm">Все задачи</Link>}>
            {attention.length ? <TaskList rows={attention} today={today} /> : (
              <EmptyState icon={ListChecks} title="Срочного нет"
                text="Здесь появятся задачи с проблемой, срочные и просроченные." />
            )}
          </Section>
          {ov.myRole ? (
            <Section title={`Мои задачи${ov.myOpenTasks ? ` (${ov.myOpenTasks})` : ''}`}>
              {mine.length ? <TaskList rows={mine} today={today} /> : (
                <EmptyState icon={ListChecks} title="На вас ничего не назначено" text="Когда Head департамента поставит задачу, она будет здесь и в уведомлениях." />
              )}
            </Section>
          ) : null}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-8">
          <Section title="Ближайшие мероприятия" action={<Link href={`${base}/events`} className="link text-sm">Все</Link>}>
            {upcoming.length ? (
              <ul className="card row-list overflow-hidden">
                {upcoming.map((e) => (
                  <li key={e.id}>
                    <Link href={`/app/calendar/${e.id}`} className="row-link">
                      <span className="grid w-12 shrink-0 place-items-center rounded-lg bg-mist-soft py-1.5 text-center font-display leading-tight text-forest">
                        <span className="tabular text-lg font-semibold">{new Date(e.starts_at).toLocaleDateString('ru-RU', { day: 'numeric', timeZone: 'Asia/Almaty' })}</span>
                        <span className="text-[0.7rem] font-semibold">{new Date(e.starts_at).toLocaleDateString('ru-RU', { month: 'short', timeZone: 'Asia/Almaty' })}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">{e.title}</span>
                        <span className="block text-sm text-subtle">{formatDateTime(e.starts_at)}{e.going ? `, идут ${e.going}` : ''}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={CalendarDays} title="Мероприятий не запланировано"
                action={ov.canManage ? <Link href={`${base}/events`} className="btn btn-secondary btn-sm">Запланировать</Link> : undefined} />
            )}
          </Section>
          <Section title="Объявления" action={<Link href={`${base}/announcements`} className="link text-sm">Все</Link>}>
            {posts.length ? (
              <ul className="grid gap-3">
                {posts.slice(0, 2).map((p) => (
                  <li key={p.id} className="card card-pad">
                    <p className="text-xs font-semibold text-subtle">{p.pinned ? 'Закреплено. ' : ''}{formatDate(p.published_at)}, {p.author ?? 'QAUYM'}</p>
                    <h3 className="mt-1 text-ink">{p.title}</h3>
                    <p className="prose-plain mt-1 line-clamp-3 text-sm text-muted">{p.body}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={Megaphone} title="Объявлений пока нет"
                action={ov.canManage ? <Link href={`${base}/announcements`} className="btn btn-secondary btn-sm">Написать команде</Link> : undefined} />
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}

type TaskRow = Awaited<ReturnType<typeof departmentTasks>>[number];
function TaskList({ rows, today }: { rows: TaskRow[]; today: string }) {
  return (
    <ul className="card row-list overflow-hidden">
      {rows.map((t) => {
        const due = t.due_date ? String(t.due_date).slice(0, 10) : null;
        return (
          <li key={t.id}>
            <Link href={`/app/tasks/${t.id}`} className="row-link">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink">{t.title}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Status value={t.status} label={TASK_STATUS[t.status as keyof typeof TASK_STATUS] ?? t.status} />
                  {t.priority === 'urgent' || t.priority === 'high' ? <span className="text-xs font-semibold text-danger">{TASK_PRIORITY[t.priority as 'high']}</span> : null}
                  {due ? <span className={clsx('text-xs', due < today ? 'font-semibold text-danger' : 'text-subtle')}>до {formatDate(due)}</span> : null}
                </span>
              </span>
              {t.assignee ? <Avatar name={t.assignee} url={t.assignee_avatar} size={28} /> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
