import type { Metadata } from 'next';
import Link from 'next/link';
import clsx from 'clsx';
import { ArrowUpRight, Building2, CalendarDays, ClipboardList, FolderKanban, GraduationCap, Library, ListChecks, Megaphone, Users, Video } from 'lucide-react';
import { pageCtx, requestLanguage } from '@/server/page';
import { can, roleLabels } from '@/server/authz';
import { myAssignments } from '@/server/domain/assignments';
import { calendarItems, nextMeeting } from '@/server/domain/events';
import { practiceUsage } from '@/server/domain/practice';
import { announcementsFor, attentionTasks, orgOverview } from '@/server/domain/organization';
import { myTasks, TASK_STATUS } from '@/server/domain/departments';
import { listPrograms } from '@/server/domain/programs';
import { CommunityLinks } from '@/components/community-links';
import { Avatar, EmptyState, ProgressBar, Section, Stat, Status, SubmissionBadge } from '@/components/ui';
import { kzDayKey, kzDayStart } from '@/lib/time';
import { localeFor, translate } from '@/lib/interface-language';

export const metadata: Metadata = { title: 'Обзор' };

export default async function Dashboard() {
  const [{ actor, db }, lang] = await Promise.all([pageCtx(), requestLanguage()]);
  const t = (value: string) => translate(lang, value);
  const date = new Intl.DateTimeFormat(localeFor(lang), { day: 'numeric', month: 'short', timeZone: 'Asia/Almaty' });
  const dateTime = new Intl.DateTimeFormat(localeFor(lang), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Almaty' });
  const now = new Date();
  const leadership = can(actor, 'org.overview');
  const staff = actor.departments.length > 0 || actor.orgRoles.length > 0;
  const learner = actor.memberPodIds.length > 0;
  const mentor = actor.mentorPodIds.length > 0;

  const [org, attention, tasks, events, news, programs, meeting, assignments, usage, mentorPods] = await Promise.all([
    leadership ? orgOverview(db, actor) : null,
    leadership ? attentionTasks(db, actor, 5) : [],
    staff ? myTasks(db, actor, 6) : [],
    calendarItems(db, actor, { from: now, to: new Date(now.getTime() + 30 * 86400_000), kinds: ['webinar', 'general', 'pod_meeting'] }),
    announcementsFor(db, actor, 3),
    listPrograms(db, actor),
    learner ? nextMeeting(db, actor, now, new Date(now.getTime() + 60 * 86400_000)) : null,
    learner ? myAssignments(db, actor, { limit: 30 }) : [],
    learner ? practiceUsage(db, actor.id) : null,
    mentor ? db.query(`select p.id, p.exam, p.number,
                         (select count(*)::int from pod_memberships m where m.pod_id = p.id and m.left_at is null) as members
                         from pods p where p.id = any($1::uuid[]) and p.archived_at is null order by p.exam, p.number`, [actor.mentorPodIds]) : [],
  ]);

  const today = kzDayKey();
  const first = actor.displayName.split(/\s+/)[0];
  const hello = lang === 'en' ? 'Hello' : lang === 'kz' ? 'Сәлем' : 'Привет';
  const roles = roleLabels(actor);
  const openAssignments = assignments.filter((a) => a.status === 'pending' || a.status === 'overdue')
    .sort((a, b) => +new Date(a.dueAt) - +new Date(b.dueAt));
  const overdueTasks = tasks.filter((t) => t.due_date && String(t.due_date).slice(0, 10) < today);
  const upcoming = events.filter((e) => e.status !== 'cancelled').slice(0, 4);
  const openPrograms = programs.filter((p) => p.status === 'open' && p.accepts_applications).slice(0, 3);

  // The one solid band at the top: what needs this person next.
  const focus = learner && meeting
    ? { icon: Video, label: t('Ближайшая встреча'), title: meeting.title, meta: dateTime.format(new Date(meeting.starts_at)), href: `/app/calendar/${meeting.id}`, cta: t('Открыть встречу'), external: meeting.meeting_url as string | null }
    : tasks[0]
      ? { icon: ListChecks, label: overdueTasks.length ? `${t('Просрочено задач')}: ${overdueTasks.length}` : t('Ваша следующая задача'), title: tasks[0].title,
          meta: `${tasks[0].dept_name ?? 'Между отделами'}${tasks[0].due_date ? `, срок ${date.format(kzDayStart(String(tasks[0].due_date).slice(0, 10)))}` : ''}`, href: `/app/tasks/${tasks[0].id}`, cta: t('Открыть задачу'), external: null }
      : upcoming[0]
        ? { icon: CalendarDays, label: t('Ближайшее мероприятие'), title: upcoming[0].title, meta: dateTime.format(new Date(upcoming[0].startsAt)), href: upcoming[0].href, cta: t('Подробнее'), external: null }
        : null;

  const quick = [
    ...(staff ? [{ href: '/app/tasks', label: t('Мои задачи'), hint: tasks.length ? `${t('Открыто')}: ${tasks.length}` : t('Открытых нет'), icon: ListChecks }] : []),
    ...(actor.departments[0] ? [{ href: `/app/departments/${actor.departments[0].slug}`, label: actor.departments[0].name, hint: actor.departments[0].role === 'head' ? t('Ваш департамент') : t('Ваша команда'), icon: FolderKanban }] : []),
    ...(leadership ? [{ href: '/app/org', label: t('Организация'), hint: t('Департаменты и отчёты'), icon: Building2 }] : []),
    ...(leadership ? [{ href: '/app/org/people', label: t('Люди и роли'), hint: t('Команда и доступы'), icon: Users }] : []),
    { href: '/app/programs', label: t('Программы'), hint: openPrograms.length ? `${t('Идёт набор')}: ${openPrograms.length}` : t('Подготовка и заявки'), icon: Library },
    { href: '/app/calendar', label: t('Мероприятия'), hint: upcoming.length ? `${t('Ближайших')}: ${upcoming.length}` : t('Календарь QAUYM'), icon: CalendarDays },
    { href: '/app/announcements', label: t('Объявления'), hint: t('Новости команды'), icon: Megaphone },
  ].slice(0, 4);

  return (
    <div className="rise">
      <header className="mb-8 flex items-center gap-4 sm:gap-5">
        <Avatar name={actor.displayName} url={actor.avatarUrl} size={64} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-calm">
            {new Intl.DateTimeFormat(localeFor(lang), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Almaty' }).format(now)}
          </p>
          <h1 className="mt-0.5 text-[1.75rem] leading-[1.1] text-ink sm:text-display">{hello}, {first}</h1>
          {roles.length ? (
            <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label={t('Ваши роли')}>
              {roles.map((r, i) => (
                <li key={r} className={clsx('inline-flex min-h-7 items-center rounded-full px-3 text-sm font-semibold',
                  i === 0 && staff ? 'bg-forest text-white' : 'bg-mist text-forest')}>{r}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </header>

      {focus ? (
        <section aria-label={focus.label} className="workspace-hero on-dark mb-8 flex flex-col gap-5 rounded-[var(--radius-card)] p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-mint"><focus.icon className="size-4" aria-hidden /> {focus.label}</p>
            <h2 className="mt-3 wrap-break-word text-[1.6rem] leading-tight text-white sm:text-[2rem]">{focus.title}</h2>
            <p className="mt-2 text-white/80">{focus.meta}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {focus.external ? <a className="btn btn-mint" href={focus.external} target="_blank" rel="noopener noreferrer">{t('Присоединиться')} <ArrowUpRight className="size-4" aria-hidden /></a> : null}
            <Link className={focus.external ? 'btn btn-secondary' : 'btn btn-mint'} href={focus.href}>{focus.cta}</Link>
          </div>
        </section>
      ) : null}

      <Section title={t('Быстрый доступ')}>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {quick.map((q) => (
            <li key={q.href}>
              <Link href={q.href} className="card card-pad group flex h-full flex-col gap-3 transition-colors duration-150 hover:border-line-strong">
                <span className="grid size-10 place-items-center rounded-lg bg-mist-soft text-forest transition-colors duration-150 group-hover:bg-mist"><q.icon className="size-5" aria-hidden /></span>
                <span>
                  <span className="block font-semibold text-ink">{q.label}</span>
                  <span className="mt-0.5 block text-sm text-subtle">{q.hint}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      {org ? (
        <Section title={t('Организация сейчас')} action={<Link href="/app/org" className="link text-sm">{t('Подробнее')}</Link>}>
          <div className="card grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4 [&>*]:bg-surface [&>*]:p-4">
            <Stat label={t('Открыто задач')} value={org.open_tasks} />
            <Stat label={t('Просрочено')} value={org.overdue_tasks} tone={org.overdue_tasks ? 'alert' : undefined} />
            <Stat label={t('Готово за 7 дней')} value={org.done_7d} />
            <Stat label={t('Заявок ждут')} value={org.applications_pending} />
          </div>
        </Section>
      ) : null}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-8">
          {leadership ? (
            <Section title={t('Требует внимания')}>
              {attention.length ? (
                <ul className="card row-list overflow-hidden">
                  {attention.map((t) => (
                    <li key={t.id}>
                      <Link href={`/app/tasks/${t.id}`} className="row-link">
                        <span className="min-w-0 flex-1">
                          <span className="block wrap-break-word font-semibold text-ink">{t.title}</span>
                          <span className="text-sm text-subtle">{t.dept_name ?? 'Между отделами'}{t.assignee ? `, ${t.assignee}` : ''}</span>
                        </span>
                        <Status value={t.status} label={TASK_STATUS[t.status as 'todo']} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState icon={ListChecks} title={t('Ничего не горит')} text="Просроченные, срочные и заблокированные задачи департаментов появятся здесь." />}
            </Section>
          ) : null}

          {staff ? (
            <Section title={t('Мои задачи')} action={<Link href="/app/tasks" className="link text-sm">{t('Все')}</Link>}>
              {tasks.length ? (
                <ul className="card row-list overflow-hidden">
                  {tasks.map((t) => {
                    const due = t.due_date ? String(t.due_date).slice(0, 10) : null;
                    return (
                      <li key={t.id}>
                        <Link href={`/app/tasks/${t.id}`} className="row-link">
                          <span className="min-w-0 flex-1">
                            <span className="block wrap-break-word font-semibold text-ink">{t.title}</span>
                            <span className="text-sm text-subtle">{t.dept_name ?? 'Между отделами'}</span>
                          </span>
                          <span className="grid justify-items-end gap-0.5">
                            <Status value={t.status} label={TASK_STATUS[t.status as 'todo']} />
                            {due ? <span className={clsx('text-xs', due < today ? 'font-semibold text-danger' : 'text-subtle')}>до {date.format(kzDayStart(due))}</span> : null}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState icon={ListChecks} title={t('Открытых задач нет')}
                  action={actor.departments[0] ? <Link href={`/app/departments/${actor.departments[0].slug}`} className="btn btn-secondary btn-sm">Открыть {actor.departments[0].name}</Link> : undefined} />
              )}
            </Section>
          ) : null}

          {learner ? (
            <Section title={t('Задания')} action={<Link href="/app/assignments" className="link text-sm">{t('Все')}</Link>}>
              {openAssignments.length ? (
                <ul className="card row-list overflow-hidden">
                  {openAssignments.slice(0, 5).map((a) => (
                    <li key={a.id}>
                      <Link href={`/app/assignments/${a.id}`} className="row-link">
                        <ClipboardList className="size-4 shrink-0 text-subtle" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block wrap-break-word font-semibold text-ink">{a.title}</span>
                          <span className="text-sm text-subtle">до {dateTime.format(new Date(a.dueAt))}, {a.podName}</span>
                        </span>
                        <SubmissionBadge status={a.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState icon={ClipboardList} title={t('Открытых заданий нет')} />}
            </Section>
          ) : null}

          {mentor ? (
            <Section title={t('Мои группы')} action={<Link href="/app/mentor" className="link text-sm">{t('Кабинет ментора')}</Link>}>
              <ul className="card row-list overflow-hidden">
                {mentorPods.map((p) => (
                  <li key={p.id}>
                    <Link href={`/app/mentor/${p.id}`} className="row-link">
                      <GraduationCap className="size-4 shrink-0 text-subtle" aria-hidden />
                      <span className="flex-1 font-semibold text-ink">{p.exam} Pod {p.number}</span>
                      <span className="text-sm text-subtle">{p.members} участн.</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {!staff && !learner && !mentor ? (
            <Section title={t('С чего начать')}>
              <div className="card card-pad grid gap-3 text-sm text-muted">
                <p>Вы вошли как участник. Подайте заявку в программу подготовки, и после зачисления здесь появятся группа, встречи и задания.</p>
                <p><Link href="/app/programs" className="btn btn-primary">{t('Открыть программы')}</Link></p>
              </div>
            </Section>
          ) : null}
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-8">
          <Section title={t('Мероприятия')} action={<Link href="/app/calendar" className="link text-sm">{t('Календарь')}</Link>}>
            {upcoming.length ? (
              <ul className="card row-list overflow-hidden">
                {upcoming.map((e) => (
                  <li key={e.id}>
                    <Link href={e.href ?? '/app/calendar'} className="row-link">
                      <span className="grid w-11 shrink-0 place-items-center rounded-lg bg-mist-soft py-1 text-center font-display leading-tight text-forest">
                        <span className="tabular text-base font-semibold">{new Date(e.startsAt).toLocaleDateString(localeFor(lang), { day: 'numeric', timeZone: 'Asia/Almaty' })}</span>
                        <span className="text-[0.65rem] font-semibold">{new Date(e.startsAt).toLocaleDateString(localeFor(lang), { month: 'short', timeZone: 'Asia/Almaty' })}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block wrap-break-word font-semibold text-ink">{e.title}</span>
                        <span className="block truncate text-sm text-subtle">{dateTime.format(new Date(e.startsAt))}{e.meta ? `, ${e.meta}` : ''}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon={CalendarDays} title={t('В ближайший месяц ничего нет')} />}
          </Section>

          {usage ? (
            <Section title={t('Практика')}>
              <div className="card card-pad">
                <p className="text-sm text-subtle">{t('Осталось ответов сегодня')}</p>
                <p className="tabular mt-1 font-display text-[2rem] font-semibold leading-none text-ink">{usage.remaining}<span className="text-lg text-subtle"> из {usage.limit}</span></p>
                <ProgressBar className="mt-3" value={usage.remaining} max={usage.limit} label={t('Остаток практики на сегодня')} />
                <Link className="btn btn-primary mt-4 w-full" href="/app/practice">{t('Начать практику')}</Link>
              </div>
            </Section>
          ) : null}

          <Section title={t('Сообщество')}>
            <CommunityLinks />
          </Section>

          <Section title={t('Объявления')} action={<Link href="/app/announcements" className="link text-sm">{t('Все')}</Link>}>
            {news.length ? (
              <ul className="grid gap-3">
                {news.map((n) => (
                  <li key={n.id} className="card card-pad">
                    <p className="flex items-center gap-2 text-xs text-subtle"><Avatar name={n.author ?? 'QAUYM'} url={n.author_avatar} size={20} /> {n.author ?? 'QAUYM'}, {date.format(new Date(n.published_at))}</p>
                    <p className="mt-2 font-semibold text-ink">{n.title}</p>
                    <p className="prose-plain mt-1 line-clamp-3 text-sm text-muted">{n.body}</p>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon={Megaphone} title={t('Новых объявлений нет')} />}
          </Section>

          {openPrograms.length ? (
            <Section title={t('Идёт набор')} action={<Link href="/app/programs" className="link text-sm">{t('Все программы')}</Link>}>
              <ul className="card row-list overflow-hidden">
                {openPrograms.map((p) => (
                  <li key={p.id}>
                    <Link href={`/app/programs/${p.id}`} className="row-link">
                      <span className="min-w-0">
                        <span className="block wrap-break-word font-semibold text-ink">{p.title}</span>
                        {p.summary ? <span className="block truncate text-sm text-subtle">{p.summary}</span> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
