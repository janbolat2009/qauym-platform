import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Clapperboard, Megaphone, ShieldCheck, CalendarPlus } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { can, platformRole, PLATFORM_ROLE_LABELS } from '@/server/authz';
import { canOpenOrg, orgShow } from '@/server/nav';
import { crossTasks, departmentsOverview, myTasks, orgMetrics, TASK_STATUS } from '@/server/domain/org';
import { OrgTabs } from '@/components/ops-tabs';
import { Badge, Card, EmptyState, PageHeader, Stat } from '@/components/ui';
import { formatDayKey, kzDayKey } from '@/lib/time';

export const metadata: Metadata = { title: 'Организация' };
export const dynamic = 'force-dynamic';

export default async function OrgHome() {
  const { actor, db } = await staffCtx(canOpenOrg);
  const show = orgShow(actor);
  const leader = can(actor, 'org.overview');
  const [metrics, depts, mine, cross] = await Promise.all([
    leader ? orgMetrics(db, actor) : Promise.resolve(null),
    leader || actor.departments.length ? departmentsOverview(db, actor) : Promise.resolve([]),
    myTasks(db, actor),
    leader ? crossTasks(db, actor) : Promise.resolve([]),
  ]);
  const today = kzDayKey();
  const roles = PLATFORM_ROLE_LABELS[platformRole(actor)];

  return (
    <>
      <PageHeader title="Организация" description={roles ? `Ваши роли: ${roles}.` : 'Отделы, задачи и публикации команды QAUYM.'} />
      <OrgTabs show={show} />

      {metrics ? (
        <section aria-labelledby="metrics" className="mb-8">
          <h2 id="metrics" className="sr-only">Показатели</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat className="card card-pad" label="Участников" value={metrics.people} />
            <Stat className="card card-pad" label="Активных Pod" value={metrics.pods} />
            <Stat className="card card-pad" label="Практиковались за 7 дней" value={metrics.active_practice_7d} />
            <Stat className="card card-pad" label="Сдано работ за 7 дней" value={metrics.submissions_7d} />
            <Stat className="card card-pad" label="Встреч Pod за 7 дней" value={metrics.meetings_7d} />
            <Stat className="card card-pad" label="Дуэлей за 7 дней" value={metrics.duels_7d} />
            <Stat className="card card-pad" label="Открытых обращений" value={metrics.open_tickets} />
          </div>
          <p className="mt-2 text-xs text-subtle">Только агрегированные числа: личные работы, чаты и отзывы здесь не показываются.</p>
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card as="section" aria-labelledby="my">
          <div className="flex items-center justify-between"><h2 id="my" className="text-lg">Мои задачи</h2>{show.tasks ? <Link className="link text-sm" href="/app/org/tasks">Все задачи</Link> : null}</div>
          {mine.length ? (
            <ul className="mt-3 divide-y divide-line">
              {mine.slice(0, 8).map((t) => (
                <li key={t.id}><Link href={`/app/org/tasks/${t.id}`} className="flex items-center justify-between gap-2 py-2.5 text-sm hover:text-forest">
                  <span className="min-w-0"><span className="block truncate font-medium">{t.title}</span><span className="text-xs text-subtle">{t.dept_name ?? 'Межотдельная'}{t.due_date ? ` · до ${formatDayKey(String(t.due_date).slice(0, 10))}` : ''}</span></span>
                  <Badge tone={t.status === 'blocked' || (t.due_date && String(t.due_date).slice(0, 10) < today) ? 'danger' : t.status === 'in_progress' ? 'brand' : 'neutral'}>{TASK_STATUS[t.status]}</Badge>
                </Link></li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-muted">Открытых задач на вас нет.</p>}
        </Card>

        <Card as="section" aria-labelledby="quick">
          <h2 id="quick" className="text-lg">Быстрые действия</h2>
          <ul className="mt-3 grid gap-2">
            {show.announcements ? <li><Link className="btn btn-secondary w-full justify-start" href="/app/org/announcements"><Megaphone className="size-4" aria-hidden /> Опубликовать объявление</Link></li> : null}
            {show.events ? <li><Link className="btn btn-secondary w-full justify-start" href="/app/org/events"><CalendarPlus className="size-4" aria-hidden /> Создать событие или вебинар</Link></li> : null}
            {can(actor, 'content.lessons.publish_all') ? <li><Link className="btn btn-secondary w-full justify-start" href="/app/ops/lessons"><Clapperboard className="size-4" aria-hidden /> Опубликовать урок для всех</Link></li> : null}
            {show.roles ? <li><Link className="btn btn-secondary w-full justify-start" href="/app/org/roles"><ShieldCheck className="size-4" aria-hidden /> Роли и доступы</Link></li> : null}
          </ul>
        </Card>
      </div>

      {depts.length ? (
        <section aria-labelledby="depts" className="mt-8">
          <h2 id="depts" className="mb-3 text-xl">Отделы</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {depts.map((d) => (
              <li key={d.id}>
                <Link href={`/app/org/departments/${d.slug}`} className="card card-pad group flex h-full flex-col hover:shadow-lift">
                  <span className="flex items-center justify-between"><span className="text-lg font-semibold group-hover:text-forest">{d.name}</span><ArrowRight className="size-4 text-subtle" aria-hidden /></span>
                  <span className="mt-1 text-sm text-muted">{d.description}</span>
                  <span className="mt-3 flex flex-wrap gap-2 text-xs">
                    <Badge tone="neutral">Руководитель: {d.head ?? 'не назначен'}</Badge>
                    <Badge tone="neutral">Состав: {d.members}</Badge>
                    <Badge tone={d.overdue_tasks ? 'danger' : 'neutral'}>Задач: {d.open_tasks}{d.overdue_tasks ? `, просрочено ${d.overdue_tasks}` : ''}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {leader ? (
        <Card as="section" aria-labelledby="cross" className="mt-8 !p-0 overflow-hidden">
          <h2 id="cross" className="px-5 pt-5 text-lg">Открытые задачи всех отделов</h2>
          {cross.length ? (
            <div className="overflow-x-auto"><table className="table mt-2">
              <thead><tr><th scope="col">Задача</th><th scope="col">Отдел</th><th scope="col">Исполнитель</th><th scope="col">Срок</th><th scope="col">Статус</th></tr></thead>
              <tbody>{cross.slice(0, 30).map((t) => (
                <tr key={t.id}>
                  <td><Link className="font-medium hover:text-forest" href={`/app/org/tasks/${t.id}`}>{t.title}</Link></td>
                  <td className="text-sm">{t.dept_name ?? 'Межотдельная'}</td>
                  <td className="text-sm">{t.assignee ?? '—'}</td>
                  <td className="tabular whitespace-nowrap text-sm">{t.due_date ? formatDayKey(String(t.due_date).slice(0, 10)) : '—'}</td>
                  <td><Badge tone={t.status === 'blocked' ? 'danger' : 'neutral'}>{TASK_STATUS[t.status]}</Badge></td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <EmptyState className="m-5" title="Открытых задач нет" />}
        </Card>
      ) : null}
    </>
  );
}
