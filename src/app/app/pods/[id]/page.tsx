import Link from 'next/link';
import type { Metadata } from 'next';
import { CalendarClock, ClipboardList, MessagesSquare, Trophy, Video } from 'lucide-react';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { getPod, podRoster } from '@/server/domain/pods';
import { plansForPod, myAssignments } from '@/server/domain/assignments';
import { calendarItems } from '@/server/domain/events';
import { notFound } from 'next/navigation';
import { Avatar, Badge, Card, EmptyState, ExamBadge, PageHeader, SubmissionBadge } from '@/components/ui';
import { formatDate, formatDateTime, formatDayKey, formatTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Pod' };
export const dynamic = 'force-dynamic';

export default async function PodPage({ params }: PageProps<'/app/pods/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const pod = await orNotFound(getPod(db, actor, id));
  const now = new Date();
  const [plans, roster, items, assignments, [channel],recordings,resources,announcements] = await Promise.all([
    plansForPod(db, actor, id),
    podRoster(db, id),
    calendarItems(db, actor, { from: now, to: new Date(now.getTime() + 30 * 86400_000), podId: id, kinds: ['pod_meeting'] }),
    myAssignments(db, actor, { podId: id, limit: 20 }),
    db.query(`select id from chat_channels where pod_id=$1 and archived_at is null limit 1`, [id]),
    db.query("select id,title,kind,duration_sec,published_at from lessons where pod_id=$1 and audience='pod' and published_at is not null order by published_at desc limit 20",[id]),
    db.query("select id,title,url from resources where pod_id=$1 order by created_at desc limit 20",[id]),
    db.query("select id,title,body,published_at from announcements where audience='pod' and pod_id=$1 order by published_at desc limit 10",[id]),
  ]);
  const plan = plans.find((p) => p.status === 'published');
  const manage = pod.myRole === 'mentor' || actor.orgRoles.includes('operations_admin');

  return (
    <>
      <PageHeader
        eyebrow={<ExamBadge exam={pod.exam} />}
        title={pod.name}
        description={pod.description ?? undefined}
        back={{ href: '/app/pods', label: 'Мои Pod' }}
        actions={
          <>
            {channel ? <Link href={`/app/community/${channel.id}`} className="btn btn-secondary"><MessagesSquare className="size-4" aria-hidden /> Чат Pod</Link> : null}
            <Link href={`/app/leaderboard?pod=${id}`} className="btn btn-secondary"><Trophy className="size-4" aria-hidden /> Рейтинг Pod</Link>
            {pod.myRole==='member'?<Link href={`/app/help?tab=feedback&pod=${id}`} className="btn btn-secondary">Оставить отзыв</Link>:null}
            {manage ? <Link href={`/app/mentor/${id}`} className="btn btn-primary">Управлять</Link> : null}
          </>
        }
      />
      {pod.archived ? <p className="mb-6 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-ink">Этот Pod в архиве. История доступна только для просмотра.</p> : null}

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="plan">
            <h2 id="plan" className="text-lg">План недели</h2>
            {plan ? (
              <>
                <p className="mt-1 text-sm text-subtle">Неделя с {formatDayKey(plan.week_start)} · опубликован {formatDate(plan.published_at)}</p>
                <h3 className="mt-3 text-base font-semibold">{plan.title}</h3>
                <div className="prose-plain mt-2 whitespace-pre-line text-sm text-ink">{plan.body || 'Описание не добавлено.'}</div>
              </>
            ) : <p className="mt-2 text-sm text-muted">Договоритесь с группой о расписании, целях и заданиях на неделю.</p>}
            {manage && plans.some((p) => p.status === 'draft') ? <p className="mt-3 text-xs text-subtle">Есть черновики планов — они видны только ментору и Operations.</p> : null}
          </Card>
          <Card><h2 className="text-lg">Материалы и записи</h2>
            {recordings.length?<div className="mt-3 flex snap-x gap-3 overflow-x-auto pb-3">{recordings.map(r=><Link key={r.id} className="block min-w-[180px] max-w-[250px] snap-start rounded-xl border border-line p-3" href={'/app/lessons/'+r.id}><div className="mb-2 grid aspect-video place-items-center rounded-lg bg-mist-soft text-forest"><Video className="size-9"/></div><strong>{r.title}</strong><p className="text-sm text-muted">{formatDate(r.published_at)}{r.duration_sec?' · '+Math.round(r.duration_sec/60)+' мин':''}</p></Link>)}</div>:<p className="mt-2 text-muted">Записей пока нет.</p>}
            {resources.length?<ul className="mt-3 divide-y divide-line">{resources.map(r=><li className="py-2" key={r.id}><a href={r.url} target="_blank" rel="noopener noreferrer" className="link">{r.title}</a></li>)}</ul>:null}
            <Link href="/app/lessons?kind=recording" className="mt-3 inline-block link">Все записи</Link>
          </Card>
          <Card><h2 className="text-lg">Объявления группы</h2>{announcements.length?<ul className="mt-3 divide-y divide-line">{announcements.map(a=><li key={a.id} className="py-3"><strong>{a.title}</strong><p className="whitespace-pre-line text-muted">{a.body}</p></li>)}</ul>:<p className="mt-2 text-muted">Объявлений пока нет.</p>}</Card>

          <Card as="section" aria-labelledby="pod-assignments">
            <div className="flex items-center justify-between gap-3">
              <h2 id="pod-assignments" className="flex items-center gap-2 text-lg"><ClipboardList className="size-5 text-forest" aria-hidden /> Мои задания в этом Pod</h2>
              <Link href={`/app/assignments?pod=${id}`} className="text-sm font-semibold text-forest hover:underline">Все</Link>
            </div>
            {assignments.length ? (
              <ul className="mt-3 divide-y divide-line">
                {assignments.slice(0, 6).map((a) => (
                  <li key={a.id}>
                    <Link href={`/app/assignments/${a.id}`} className="flex items-center gap-3 py-3 hover:text-forest">
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{a.title}</span><span className="tabular text-xs text-subtle">Срок: {formatDateTime(a.dueAt)}</span></span>
                      <SubmissionBadge status={a.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">{manage ? 'Вы ведёте этот Pod — задания выдаются в рабочем пространстве ментора.' : 'Заданий пока нет.'}</p>}
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="meetings">
            <h2 id="meetings" className="flex items-center gap-2 text-lg"><CalendarClock className="size-5 text-forest" aria-hidden /> Встречи</h2>
            {items.length ? (
              <ul className="mt-3 grid gap-2">
                {items.slice(0, 4).map((e) => (
                  <li key={e.id}>
                    <Link href={e.href} className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2.5 hover:border-forest/40">
                      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-mist-soft text-center leading-none">
                        <span className="tabular font-display text-lg font-extrabold text-forest">{formatDate(e.startsAt).split(' ')[0]}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{e.title}</span>
                        <span className="tabular block text-xs text-subtle first-letter:uppercase">{formatDate(e.startsAt, { weekday: true })}, {formatTime(e.startsAt)}</span>
                      </span>
                      {e.status === 'cancelled' ? <Badge tone="danger">Отменена</Badge> : <Video className="size-4 text-calm" aria-hidden />}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">Ближайших встреч нет.</p>}
          </Card>

          <Card as="section" aria-labelledby="people">
            <h2 id="people" className="text-lg">Участники</h2>
            {pod.mentor ? (
              <div className="mt-3 flex items-center gap-3 rounded-2xl bg-mist-soft/70 p-3">
                <Avatar name={pod.mentor.name} url={pod.mentor.avatarUrl} />
                <div><p className="text-sm font-semibold">{pod.mentor.name}</p><p className="text-xs text-subtle">Ментор</p></div>
              </div>
            ) : <p className="mt-2 text-sm text-subtle">Ментор пока не назначен.</p>}
            {roster.length ? (
              <ul className="mt-3 grid gap-2">
                {roster.map((m) => (
                  <li key={m.user_id} className="flex items-center gap-3 text-sm">
                    <Avatar name={m.display_name} url={m.avatar_url} size={30} />
                    <span className="flex-1 truncate">{m.display_name}{m.user_id === actor.id ? <span className="text-subtle"> (вы)</span> : null}</span>
                  </li>
                ))}
              </ul>
            ) : <EmptyState className="mt-3 !py-6" title="В Pod пока нет участников" />}
          </Card>
        </div>
      </div>
    </>
  );
}
