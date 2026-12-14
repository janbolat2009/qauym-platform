import Link from 'next/link';
import { pageCtx } from '@/server/page';
import { podsForActor } from '@/server/domain/pods';
import { podPoints, myPointHistory } from '@/server/domain/pod-points';
import { Avatar, Card, PageHeader, EmptyState } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { isOps } from '@/server/authz';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Рейтинг Pod' };

export default async function LeaderboardPage({searchParams}: PageProps<'/app/leaderboard'>) {
  const {actor,db} = await pageCtx();
  const sp = await searchParams;
  const pods = (await podsForActor(db,actor,{all:isOps(actor)})).filter(p=>!p.archived);
  const pod = pods.find(p=>p.id===sp.pod) ?? pods[0];
  const [rows, history] = pod ? await Promise.all([podPoints(db,actor,pod.id),myPointHistory(db,actor,pod.id)]) : [[],[]];
  return <>
    <PageHeader title="Рейтинг Study Pod" description="Баллы начисляет ментор за работу в группе." back={{href:'/app/practice',label:'Практика'}} />
    <div className="mb-4 flex flex-wrap gap-2">{pods.map(p=><Link className="chip" aria-current={p.id===pod?.id?'true':undefined} key={p.id} href={'/app/leaderboard?pod='+p.id}>{p.name}</Link>)}</div>
    {!pod ? <EmptyState title="Вы пока не состоите в Study Pod" /> : <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
      <Card><h2 className="text-lg">{pod.name}</h2><ol className="mt-4 divide-y divide-line">{rows.map((r,i)=><li key={r.user_id} className="flex items-center gap-3 py-3"><span className="w-7 text-muted">{i+1}</span><Avatar name={r.display_name} url={r.avatar_url}/><span className="flex-1">{r.display_name}</span><strong>{r.points}</strong></li>)}</ol></Card>
      <Card><h2 className="text-lg">Мои начисления</h2>{history.length?<ul className="mt-3 divide-y divide-line">{history.map((h,i)=><li className="py-3" key={i}><strong>+{h.points}</strong> · {h.reason}<p className="text-sm text-muted">{formatDateTime(h.created_at)}</p></li>)}</ul>:<p className="mt-3 text-muted">Начислений пока нет.</p>}</Card>
    </div>}
  </>;
}
