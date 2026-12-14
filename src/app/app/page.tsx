import Link from 'next/link';
import { platformRole } from '@/server/authz';
import { pageCtx } from '@/server/page';
import { podsForActor } from '@/server/domain/pods';
import { myAssignments } from '@/server/domain/assignments';
import { nextMeeting } from '@/server/domain/events';
import { practiceUsage } from '@/server/domain/practice';
import { announcementsFor } from '@/server/domain/org';
import { assignmentProgress, periodRange } from '@/server/domain/progress';
import { formatDateTime } from '@/lib/time';
import { Card, SubmissionBadge, PageHeader, ProgressBar, ExamBadge, Avatar } from '@/components/ui';
import { ArrowUpRight, CalendarDays, ClipboardList, Target, Video, Users, MapPin, Bell } from 'lucide-react';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { languageOf,translate } from '@/lib/interface-language';

export const metadata = { title: 'Обзор' };
export const dynamic = 'force-dynamic';

export default async function Dashboard({searchParams}:PageProps<'/app'>) {
  const {actor,db} = await pageCtx();
  if (['admin','support_agent'].includes(platformRole(actor)) && (await searchParams).view !== 'member') redirect('/app/ops');
  if(actor.mentorPodIds.length&&(!actor.memberPodIds.length||(await searchParams).view!=='member')) redirect('/app/mentor');
  const language=languageOf((await cookies()).get('kaum_language')?.value);
  const t=(value:string)=>translate(language,value);
  const now=new Date();
  const [pods, assignments, meeting, usage, progress, news] = await Promise.all([
    podsForActor(db,actor), myAssignments(db,actor,{limit:60}),
    nextMeeting(db,actor,now,new Date(now.getTime()+90*86400_000)),
    practiceUsage(db,actor.id), assignmentProgress(db,actor.id,periodRange('7d')), announcementsFor(db,actor,3),
  ]);
  const open=assignments.filter(a=>a.status==='pending'||a.status==='overdue').sort((a,b)=>+new Date(a.dueAt)-+new Date(b.dueAt));
  const overdue=open.filter(a=>a.status==='overdue');
  const pending=open.filter(a=>a.status==='pending');
  const list=(items:typeof open)=>items.length?<ul className="mt-2 divide-y divide-line">{items.slice(0,5).map(a=><li key={a.id}><Link className="workspace-row flex flex-wrap items-center justify-between gap-3 px-2 py-3" href={'/app/assignments/'+a.id}><span className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mist-soft text-forest"><ClipboardList className="size-4" aria-hidden /></span><span className="min-w-0"><strong className="block text-sm">{a.title}</strong><small className="text-muted">{formatDateTime(a.dueAt)} · {a.podName}</small></span></span><SubmissionBadge status={a.status}/></Link></li>)}</ul>:<p className="py-4 text-sm text-muted">{t("Нет заданий.")}</p>;
  return <div>
    <PageHeader title={(language==='en'?'Hello, ':language==='kz'?'Сәлем, ':'Привет, ')+actor.displayName.split(' ')[0]} description={new Intl.DateTimeFormat(language==='kz'?'kk-KZ':language==='en'?'en-GB':'ru-RU',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Qyzylorda'}).format(now)} actions={<Link className="btn btn-secondary" href="/app/calendar"><CalendarDays className="size-4" aria-hidden />{t("Открыть календарь")}</Link>}/>
    <div className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
      <div className="grid min-w-0 content-start gap-5">
        <Card className="workspace-hero min-h-52">
          <p className="flex items-center gap-2 text-sm font-semibold text-mint"><Video className="size-4" aria-hidden />{t("Ближайшая встреча")}</p>
          {meeting?<div className="mt-4"><h2 className="max-w-lg text-3xl text-white">{meeting.title}</h2><p className="mt-2 text-sm text-white/85">{meeting.meta} · {formatDateTime(meeting.starts_at)}</p>
            <p className="mt-2 flex items-center gap-2 text-sm text-white/85"><MapPin className="size-4" aria-hidden />{meeting.meeting_format==='offline'?t('Офлайн')+' · '+(meeting.location||''):meeting.meeting_format==='online'||meeting.meeting_url?t('Онлайн'):t('Формат уточнит группа')}</p>
            <div className="mt-5 flex flex-wrap gap-2">{meeting.meeting_url?<a className="btn btn-mint" href={meeting.meeting_url} target="_blank" rel="noopener noreferrer">{t("Присоединиться")} <ArrowUpRight className="size-4" aria-hidden /></a>:null}<Link className="btn btn-secondary" href={'/app/calendar/'+meeting.id}>{t("Подробнее")}</Link></div></div>:<div className="mt-4"><h2 className="text-2xl text-white">{t('Встреч пока нет.')}</h2><Link className="btn btn-mint mt-5" href="/app/calendar">{t("Открыть календарь")}</Link></div>}
        </Card>
        <Card>
          <div className="flex items-center justify-between gap-2"><h2 className="text-xl">{t("Все задания")}</h2><Link className="btn btn-ghost btn-sm" href="/app/assignments">{t("Подробнее")} <ArrowUpRight className="size-4" aria-hidden /></Link></div>
          {overdue.length>0?<div className="mt-4 rounded-xl border border-danger/15 bg-danger-soft/40 p-3"><h3 className="text-base text-danger">{t('Просрочено')} · {overdue.length}</h3>{list(overdue)}</div>:null}
          <h3 className="mt-4 text-base">{t('К выполнению')} · {pending.length}</h3>{list(pending)}
        </Card>
        <Card><h2 className="flex items-center gap-2 text-xl"><Bell className="size-5 text-forest" aria-hidden />{t("Объявления")}</h2>{news.length?<ul className="mt-2 divide-y divide-line">{news.map(n=><li key={n.id} className="py-3"><strong className="text-sm">{n.title}</strong><p className="mt-1 text-sm text-muted whitespace-pre-line">{n.body}</p></li>)}</ul>:<p className="mt-3 text-sm text-muted">{t("Новых объявлений нет.")}</p>}</Card>
      </div>
      <div className="grid min-w-0 content-start gap-5">
        <Card><div className="flex items-center justify-between"><h2 className="text-xl">{t("Мои группы")}</h2><Users className="size-5 text-forest" aria-hidden /></div>
          {pods.length?<ul className="mt-3 grid gap-2">{pods.map(p=><li key={p.id}><Link className="workspace-row flex items-center gap-3 border border-line p-3" href={'/app/pods/'+p.id}><Avatar name={p.name} size={38}/><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{p.name}</p><div className="mt-1"><ExamBadge exam={p.exam}/></div></div><ArrowUpRight className="size-4 text-subtle" aria-hidden /></Link></li>)}</ul>:<p className="mt-3 text-sm text-muted">{language==='en'?'No groups yet':language==='kz'?'Топтар әлі жоқ':'Пока нет групп'}</p>}
          <Link href="/app/pods" className="btn btn-secondary mt-4 w-full">{t("Мои Pod")}</Link>
        </Card>
        <Card><h2 className="text-lg">{t("Прогресс за неделю")}</h2><div className="mt-3 flex items-baseline gap-2"><strong className="tabular font-display text-4xl">{progress.submitted}<span className="text-xl text-subtle">/{progress.assigned}</span></strong><span className="text-xs text-muted">{language==='en'?'Completed':language==='kz'?'Орындалған':'Выполнено'}</span></div><ProgressBar className="mt-3" value={progress.submitted} max={progress.assigned} label={t("Прогресс за неделю")}/><Link className="btn btn-ghost mt-3 !px-0" href="/app/progress">{t("Мой прогресс")} <ArrowUpRight className="size-4" aria-hidden /></Link></Card>
        <Card className="bg-mist-soft/50"><h2 className="flex items-center gap-2 text-lg"><Target className="size-5 text-forest" aria-hidden />{t("Практика")}</h2><p className="mt-2 text-sm text-muted">{language==='en'?'Attempts remaining':language==='kz'?'Қалған жауаптар':'Осталось ответов'}</p><p className="tabular font-display text-4xl font-extrabold text-forest">{usage.remaining}<span className="text-xl text-subtle">/{usage.limit}</span></p><ProgressBar className="mt-2" value={usage.remaining} max={usage.limit} label={t("Практика")}/><Link className="mt-4 btn btn-primary w-full" href="/app/practice">{t("Начать практику")} <ArrowUpRight className="size-4" aria-hidden /></Link></Card>
      </div>
    </div>
  </div>;
}
