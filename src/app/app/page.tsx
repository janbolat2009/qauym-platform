import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, CalendarClock, ClipboardList, Megaphone, PlayCircle, Sparkles, Target, Trophy, Video, Inbox } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { podsForActor } from '@/server/domain/pods';
import { myAssignments } from '@/server/domain/assignments';
import { calendarItems, getEvent } from '@/server/domain/events';
import { dailyQuestion, practiceUsage, wordOfTheDay, PRACTICE_DAILY_LIMIT } from '@/server/domain/practice';
import { continueLesson } from '@/server/domain/lessons';
import { computeProgress } from '@/server/domain/progress';
import { activeSeason, standings } from '@/server/domain/duels';
import { announcementsFor } from '@/server/domain/org';
import { can, isOps, type Actor, type Exam } from '@/server/authz';
import { formatDate, formatDateTime, formatTime, kzDayKey, plural, relativeFromNow } from '@/lib/time';
import { Badge, Card, EmptyState, ExamBadge, SubmissionBadge } from '@/components/ui';
import { BarChart } from '@/components/charts';
import type { Database } from '@/server/db/client';

export const metadata: Metadata = { title: 'Обзор' };

function greeting() {
  const h = (new Date().getUTCHours() + 5) % 24;
  return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
}

export default async function Dashboard() {
  const { actor, db } = await pageCtx();
  const now = new Date();
  const exam = (actor.examTracks[0] ?? 'SAT') as Exam;
  const [pods, assignments, upcoming, daily, usage, word, lesson, progress, season, news] = await Promise.all([
    podsForActor(db, actor),
    myAssignments(db, actor, { limit: 60 }),
    calendarItems(db, actor, { from: now, to: new Date(now.getTime() + 21 * 86400_000), kinds: ['pod_meeting', 'webinar', 'general'] }),
    dailyQuestion(db, actor, exam),
    practiceUsage(db, actor.id),
    wordOfTheDay(db),
    continueLesson(db, actor),
    computeProgress(db, actor, '7d'),
    activeSeason(db, 'global'),
    announcementsFor(db, actor, 3),
  ]);
  const myPods = pods.filter((p) => p.myRole === 'member');
  const open = assignments.filter((a) => a.status === 'pending' || a.status === 'overdue').sort((x, y) => +new Date(x.dueAt) - +new Date(y.dueAt));
  const nextMeetingItem = upcoming.find((u) => u.status === 'scheduled' && new Date(u.endsAt) > now);
  const nextMeeting = nextMeetingItem ? (await getEvent(db, actor, nextMeetingItem.id)).event : null;
  const board = season ? await standings(db, season.id, 500) : [];
  const myRank = board.findIndex((r) => r.user_id === actor.id);

  const todo: { label: string; sub: string; href: string; icon: typeof Target }[] = [];
  const firstOverdue = open.find((a) => a.status === 'overdue');
  const firstPending = open.find((a) => a.status === 'pending');
  if (firstOverdue) todo.push({ label: firstOverdue.title, sub: `Просрочено · ${firstOverdue.podName}`, href: `/app/assignments/${firstOverdue.id}`, icon: ClipboardList });
  if (firstPending) todo.push({ label: firstPending.title, sub: `Срок ${relativeFromNow(firstPending.dueAt)} · ${firstPending.podName}`, href: `/app/assignments/${firstPending.id}`, icon: ClipboardList });
  if (daily.question && !daily.reveal) todo.push({ label: 'Вопрос дня', sub: `${exam} · засчитывается первый ответ`, href: '/app/practice', icon: Sparkles });
  if (usage.remaining > 0) todo.push({ label: 'Случайная практика', sub: `Осталось ${usage.remaining} из ${PRACTICE_DAILY_LIMIT} ответов на сегодня`, href: '/app/practice#random', icon: Target });
  if (lesson) todo.push({ label: `Продолжить урок: ${lesson.title}`, sub: 'С места, где вы остановились', href: `/app/lessons/${lesson.id}`, icon: PlayCircle });
  const primary = todo[0];

  return (
    <div className="grid gap-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium first-letter:uppercase text-subtle">{formatDate(now, { weekday: true })}</p>
          <h1 className="text-[1.75rem] leading-tight sm:text-[2.1rem]">{greeting()}, {actor.displayName.split(' ')[0]}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {myPods.length ? myPods.map((p) => (
            <Link key={p.id} href={`/app/pods/${p.id}`} className="badge badge-dark !px-3 !py-1.5">{p.name}</Link>
          )) : <Badge tone="neutral">Pod ещё не назначен</Badge>}
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <section className="on-dark relative overflow-hidden rounded-[var(--radius-card)] bg-forest p-6 text-ivory sm:p-7" aria-labelledby="today">
          <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -right-16 -top-16 size-64 text-mint/20" fill="none" stroke="currentColor">
            <circle cx="100" cy="100" r="98" /><circle cx="100" cy="100" r="70" strokeDasharray="2 5" /><circle cx="100" cy="100" r="40" />
          </svg>
          <h2 id="today" className="relative text-xs font-semibold uppercase tracking-[0.12em] text-mint">Сегодня</h2>
          {primary ? (
            <>
              <p className="relative mt-2 max-w-lg font-display text-2xl font-extrabold leading-tight sm:text-[1.7rem]">{primary.label}</p>
              <p className="relative mt-1 text-sm text-ivory/80">{primary.sub}</p>
              <ul className="relative mt-5 grid gap-2">
                {todo.slice(1, 4).map((t) => (
                  <li key={t.href + t.label}>
                    <Link href={t.href} className="flex min-h-11 items-center gap-3 rounded-2xl bg-ivory/8 px-3 py-2 text-sm hover:bg-ivory/14">
                      <t.icon className="size-4 shrink-0 text-mint" aria-hidden />
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{t.label}</span><span className="block truncate text-xs text-ivory/70">{t.sub}</span></span>
                      <ArrowRight className="size-4 shrink-0 text-ivory/60" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={primary.href} className="btn btn-mint btn-lg relative mt-6">Продолжить подготовку <ArrowRight className="size-4" aria-hidden /></Link>
            </>
          ) : (
            <>
              <p className="relative mt-2 font-display text-2xl font-extrabold">На сегодня всё сделано</p>
              <p className="relative mt-1 text-sm text-ivory/80">Лимит практики исчерпан, срочных заданий нет. Можно посмотреть урок или вызвать кого-нибудь на дуэль.</p>
              <div className="relative mt-6 flex flex-wrap gap-2">
                <Link href="/app/lessons" className="btn btn-mint">Уроки</Link>
                <Link href="/app/duels" className="btn border border-ivory/40 text-ivory hover:bg-ivory/10">Дуэли</Link>
              </div>
            </>
          )}
        </section>

        <Card as="section" aria-labelledby="next-meeting" className="flex flex-col">
          <h2 id="next-meeting" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-subtle">
            <CalendarClock className="size-4 text-forest" aria-hidden /> Ближайшая встреча
          </h2>
          {nextMeeting ? (
            <div className="mt-3 flex flex-1 flex-col">
              <p className="font-display text-xl font-extrabold leading-snug text-ink">{nextMeeting.title}</p>
              <p className="tabular mt-1 text-sm font-semibold first-letter:uppercase text-forest">{formatDate(nextMeeting.starts_at, { weekday: true })}, {formatTime(nextMeeting.starts_at)}–{formatTime(nextMeeting.ends_at)}</p>
              <dl className="mt-3 grid gap-1 text-sm text-muted">
                {nextMeeting.pod_exam ? <div><dt className="inline">Pod: </dt><dd className="inline font-medium text-ink">{nextMeeting.pod_exam} Pod {nextMeeting.pod_number}</dd></div> : null}
                {nextMeeting.organizer_name ? <div><dt className="inline">Ведёт: </dt><dd className="inline font-medium text-ink">{nextMeeting.organizer_name}</dd></div> : null}
                <div><dt className="inline">Начало: </dt><dd className="inline">{relativeFromNow(nextMeeting.starts_at)}</dd></div>
              </dl>
              <div className="mt-auto flex flex-wrap gap-2 pt-5">
                {nextMeeting.meeting_url ? (
                  <a href={nextMeeting.meeting_url} target="_blank" rel="noopener noreferrer" className="btn btn-primary"><Video className="size-4" aria-hidden /> Подключиться</a>
                ) : null}
                <Link href={`/app/calendar/${nextMeeting.id}`} className="btn btn-secondary">Подробнее</Link>
              </div>
              {!nextMeeting.meeting_url ? <p className="mt-2 text-xs text-subtle">Ссылку на встречу добавит организатор.</p> : null}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">В ближайшие три недели встреч нет. <Link href="/app/calendar" className="link">Открыть календарь</Link></p>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card as="section" aria-labelledby="week">
          <div className="flex items-center justify-between gap-3">
            <h2 id="week" className="text-lg">Прогресс за 7 дней</h2>
            <Link href="/app/progress" className="text-sm font-semibold text-forest hover:underline">Подробнее</Link>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-4">
            <MiniStat label="Активных дней" value={`${progress.activeDays}/7`} />
            <MiniStat label="Точность" value={progress.accuracy.total ? `${Math.round((progress.accuracy.correct / progress.accuracy.total) * 100)}%` : '—'} hint={`${progress.accuracy.total} ${plural(progress.accuracy.total, 'ответ', 'ответа', 'ответов')}`} />
            <MiniStat label="Сдано" value={`${progress.assignments.submitted}/${progress.assignments.assigned}`} hint="заданий за период" />
          </div>
          <BarChart className="mt-5" height={110} label="Ответы по дням" data={progress.series.map((d) => ({ key: d.day, label: d.day.slice(8), value: d.answers, secondary: d.correct }))} />
          <p className="mt-2 flex gap-4 text-xs text-subtle"><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-sage" aria-hidden />Ответы</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-forest" aria-hidden />Верные</span></p>
        </Card>

        <Card as="section" aria-labelledby="deadlines">
          <div className="flex items-center justify-between gap-3">
            <h2 id="deadlines" className="text-lg">Дедлайны</h2>
            <Link href="/app/assignments" className="text-sm font-semibold text-forest hover:underline">Все задания</Link>
          </div>
          {open.length ? (
            <ul className="mt-3 divide-y divide-line">
              {open.slice(0, 5).map((a) => (
                <li key={a.id}>
                  <Link href={`/app/assignments/${a.id}`} className="flex items-center gap-3 py-3 hover:text-forest">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{a.title}</span>
                      <span className="tabular block text-xs text-subtle">{formatDateTime(a.dueAt)} · {a.podName}</span>
                    </span>
                    <SubmissionBadge status={a.status} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">Открытых заданий нет.</p>
          )}
        </Card>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        <Card as="section" aria-labelledby="qod">
          <h2 id="qod" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-subtle"><Sparkles className="size-4 text-forest" aria-hidden /> Вопрос дня · {exam}</h2>
          {daily.question ? (
            <>
              <p className="mt-3 line-clamp-3 text-sm font-medium text-ink">{daily.question.stem}</p>
              <div className="mt-4">{daily.reveal ? <Badge tone={daily.reveal.isCorrect ? 'success' : 'neutral'}>{daily.reveal.isCorrect ? 'Вы ответили верно' : 'Ответ принят'}</Badge> : <Link href="/app/practice" className="btn btn-primary btn-sm">Ответить</Link>}</div>
            </>
          ) : <p className="mt-3 text-sm text-muted">Вопрос на сегодня ещё не опубликован.</p>}
        </Card>
        <Card as="section" aria-labelledby="wod">
          <h2 id="wod" className="text-xs font-semibold uppercase tracking-[0.12em] text-subtle">Слово дня</h2>
          {word ? (
            <>
              <p className="mt-3 font-display text-2xl font-extrabold text-forest">{word.word}</p>
              <p className="text-xs text-subtle">{[word.pronunciation, word.part_of_speech].filter(Boolean).join(' · ')}</p>
              <p className="mt-2 line-clamp-3 text-sm text-ink">{word.definition}</p>
            </>
          ) : <p className="mt-3 text-sm text-muted">Словарь пока пуст.</p>}
        </Card>
        <Card as="section" aria-labelledby="rank">
          <h2 id="rank" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-subtle"><Trophy className="size-4 text-forest" aria-hidden /> Рейтинг дуэлей</h2>
          {myRank >= 0 ? (
            <>
              <p className="tabular mt-3 font-display text-3xl font-extrabold text-ink">#{myRank + 1}</p>
              <p className="text-sm text-muted">{board[myRank].points} {plural(board[myRank].points, 'очко', 'очка', 'очков')} · {season?.title}</p>
            </>
          ) : <p className="mt-3 text-sm text-muted">Сыграйте первую дуэль, чтобы попасть в рейтинг.</p>}
          <Link href="/app/leaderboard" className="mt-4 inline-block text-sm font-semibold text-forest hover:underline">Лидерборд</Link>
        </Card>
        <Card as="section" aria-labelledby="lesson">
          <h2 id="lesson" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-subtle"><PlayCircle className="size-4 text-forest" aria-hidden /> Уроки</h2>
          {lesson ? (
            <>
              <p className="mt-3 line-clamp-2 text-sm font-semibold text-ink">{lesson.title}</p>
              <Link href={`/app/lessons/${lesson.id}`} className="btn btn-secondary btn-sm mt-4">Продолжить</Link>
            </>
          ) : (
            <>
              <p className="mt-3 text-sm text-muted">Записи встреч и уроки по вашим направлениям.</p>
              <Link href="/app/lessons" className="btn btn-secondary btn-sm mt-4">Открыть библиотеку</Link>
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card as="section" aria-labelledby="news">
          <h2 id="news" className="flex items-center gap-2 text-lg"><Megaphone className="size-5 text-forest" aria-hidden /> Объявления</h2>
          {news.length ? (
            <ul className="mt-3 divide-y divide-line">
              {news.map((n) => (
                <li key={n.id} className="py-3">
                  <p className="font-semibold text-ink">{n.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-sm text-muted">{n.body}</p>
                  <p className="mt-1 text-xs text-subtle">{formatDate(n.published_at)}{n.author ? ` · ${n.author}` : ''}</p>
                </li>
              ))}
            </ul>
          ) : <EmptyState className="mt-3 !py-6" title="Объявлений пока нет" />}
        </Card>
        <StaffSummary actor={actor} db={db} />
      </div>
    </div>
  );
}

function MiniStat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-mist-soft/70 p-3">
      <div className="truncate text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-subtle">{label}</div>
      <div className="tabular mt-1 font-display text-xl font-extrabold text-ink">{value}</div>
      {hint ? <div className="truncate text-[0.7rem] text-muted">{hint}</div> : null}
    </div>
  );
}

async function StaffSummary({ actor, db }: { actor: Actor; db: Database }) {
  const items: { label: string; value: number; href: string }[] = [];
  if (actor.mentorPodIds.length) {
    const [{ n }] = await db.query(`select count(*)::int as n from help_requests where pod_id = any($1::uuid[]) and status <> 'resolved'`, [actor.mentorPodIds]);
    items.push({ label: 'Открытых запросов помощи в ваших Pod', value: n, href: '/app/mentor' });
  }
  if (isOps(actor)) {
    const [{ n }] = await db.query(`select count(*)::int as n from support_tickets where queue='operations' and status in ('open','in_progress')`);
    const [{ m }] = await db.query(`select count(*)::int as m from pods p where p.archived_at is null and not exists (select 1 from mentor_assignments ma where ma.pod_id=p.id and ma.ended_at is null)`);
    items.push({ label: 'Обращений в очереди Operations', value: n, href: '/app/support' });
    items.push({ label: 'Pod без ментора', value: m, href: '/app/ops/pods' });
  }
  if (actor.departments.length || can(actor, 'org.overview')) {
    const [{ n }] = await db.query(`select count(*)::int as n from department_tasks where assignee_id=$1 and status <> 'done'`, [actor.id]);
    items.push({ label: 'Ваших открытых задач', value: n, href: '/app/org/tasks' });
  }
  if (!items.length) {
    return (
      <Card as="section" aria-labelledby="help-card">
        <h2 id="help-card" className="text-lg">Нужна помощь?</h2>
        <p className="mt-2 text-sm text-muted">Если застряли на задании — напишите ментору. Технические проблемы — в поддержку.</p>
        <div className="mt-4 flex flex-wrap gap-2"><Link href="/app/help" className="btn btn-secondary btn-sm">Помощь и поддержка</Link></div>
      </Card>
    );
  }
  return (
    <Card as="section" aria-labelledby="work">
      <h2 id="work" className="flex items-center gap-2 text-lg"><Inbox className="size-5 text-forest" aria-hidden /> Рабочее пространство</h2>
      <ul className="mt-3 divide-y divide-line">
        {items.map((i) => (
          <li key={i.label}>
            <Link href={i.href} className="flex items-center justify-between gap-3 py-3 text-sm hover:text-forest">
              <span>{i.label}</span>
              <span className="tabular font-display text-lg font-extrabold">{i.value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export const dynamic = 'force-dynamic';
void kzDayKey; void ExamBadge;
