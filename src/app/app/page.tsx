import Link from 'next/link';
import { pageCtx } from '@/server/page';
import { podsForActor } from '@/server/domain/pods';
import { myAssignments } from '@/server/domain/assignments';
import { nextMeeting } from '@/server/domain/events';
import { practiceUsage } from '@/server/domain/practice';
import { announcementsFor } from '@/server/domain/org';
import { assignmentProgress, periodRange } from '@/server/domain/progress';
import { formatDateTime } from '@/lib/time';
import { Card, SubmissionBadge, PageHeader } from '@/components/ui';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { languageOf,translate } from '@/lib/interface-language';

export const metadata = { title: 'Обзор' };
export const dynamic = 'force-dynamic';

export default async function Dashboard({searchParams}:PageProps<'/app'>) {
  const {actor,db} = await pageCtx();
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
  const list=(items:typeof open)=>items.length?<ul className="divide-y divide-line">{items.map(a=><li key={a.id}><Link className="flex items-center justify-between gap-3 py-3" href={'/app/assignments/'+a.id}><span><strong className="block">{a.title}</strong><small className="text-muted">{formatDateTime(a.dueAt)} · {a.podName}</small></span><SubmissionBadge status={a.status}/></Link></li>)}</ul>:<p className="py-4 text-muted">{t("Нет заданий.")}</p>;
  return <div className="grid gap-5">
    <PageHeader title={(language==='en'?'Hello, ':language==='kz'?'Сәлем, ':'Привет, ')+actor.displayName.split(' ')[0]} description={new Intl.DateTimeFormat(language==='kz'?'kk-KZ':language==='en'?'en-GB':'ru-RU',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Qyzylorda'}).format(now)} actions={<>{pods.map(p=><Link key={p.id} href={'/app/pods/'+p.id} className="chip">{p.name}</Link>)}{actor.mentorPodIds.length?<Link className="btn btn-primary" href="/app/mentor">{t("Мои группы")}</Link>:null}</>}/>
    <Card className="bg-mist-soft">
      <h2 className="text-lg text-forest">{t("Ближайшая встреча")}</h2>
      {meeting?<div className="mt-4"><h3 className="text-2xl">{meeting.title}</h3><p className="mt-2 text-muted">{meeting.meta} · {formatDateTime(meeting.starts_at)}</p>
        <p className="mt-1">{meeting.meeting_format==='offline'?t('Офлайн')+' · '+meeting.location:meeting.meeting_format==='online'||meeting.meeting_url?t('Онлайн'):t('Формат уточнит группа')}</p>
        <div className="mt-4 flex flex-wrap gap-2">{meeting.meeting_url?<a className="btn btn-primary" href={meeting.meeting_url} target="_blank" rel="noopener noreferrer">{t("Присоединиться")}</a>:null}<Link className="btn btn-secondary" href={'/app/calendar/'+meeting.id}>{t("Подробнее")}</Link></div></div>:<p className="mt-3 text-muted">{t('Встреч пока нет.')} <Link className="link" href="/app/calendar">{t("Открыть календарь")}</Link></p>}
    </Card>
    <div className="grid gap-5 lg:grid-cols-2">
      <Card><h2 className="text-lg">{t('К выполнению')} ({pending.length})</h2>{list(pending)}<Link className="link" href="/app/assignments">{t("Все задания")}</Link></Card>
      <Card><h2 className="text-lg">{t('Просрочено')} ({overdue.length})</h2>{list(overdue)}</Card>
    </div>
    <Card><h2 className="text-lg">{t("Объявления")}</h2>{news.length?<ul className="mt-2 divide-y divide-line">{news.map(n=><li key={n.id} className="py-3"><strong>{n.title}</strong><p className="text-muted whitespace-pre-line">{n.body}</p></li>)}</ul>:<p className="mt-3 text-muted">{t("Новых объявлений нет.")}</p>}</Card>
    <div className="grid gap-5 sm:grid-cols-2">
      <Card><h2 className="text-lg">{t("Прогресс за неделю")}</h2><p className="mt-3">{language==='en'?'Completed':language==='kz'?'Орындалған':'Выполнено'} {progress.submitted}/{progress.assigned}</p><Link className="mt-3 inline-block link" href="/app/progress">{t("Мой прогресс")}</Link></Card>
      <Card><h2 className="text-lg">{t("Практика")}</h2><p className="mt-3">{language==='en'?'Attempts remaining':language==='kz'?'Қалған жауаптар':'Осталось ответов'} {usage.remaining}/{usage.limit}</p><Link className="mt-3 btn btn-primary" href="/app/practice">{t("Начать практику")}</Link></Card>
    </div>
  </div>;
}
