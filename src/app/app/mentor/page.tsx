import Link from 'next/link';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Users, ClipboardList, MessageCircleQuestion, ArrowUpRight, CalendarCheck } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { podsForActor } from '@/server/domain/pods';
import { currentCycle } from '@/server/domain/reports';
import { isOps } from '@/server/authz';
import { Badge, EmptyState, ExamBadge, PageHeader, Card, Stat } from '@/components/ui';
import { formatDateTime, plural } from '@/lib/time';

export const metadata: Metadata = { title: 'Рабочее пространство ментора' };
export const dynamic = 'force-dynamic';

export default async function MentorHome() {
  const { actor, db } = await pageCtx();
  const ops = isOps(actor);
  if (!actor.mentorPodIds.length && !ops) redirect('/app');
  const all = await podsForActor(db, actor, { all: ops });
  const pods = all.filter((p) => !p.archived && (ops || p.myRole === 'mentor'));
  const ids = pods.map((p) => p.id);
  const cycle = await currentCycle(db);
  const [counts, reports] = await Promise.all([
    db.query(
      `select p.id,
              (select count(*)::int from help_requests h where h.pod_id=p.id and h.status='open') as help,
              (select count(*)::int from assignments a where a.pod_id=p.id and a.status='open') as open_asg,
              (select count(*)::int from events e where e.pod_id=p.id and e.status='scheduled' and e.starts_at < now()
                 and exists (select 1 from pod_memberships pm where pm.pod_id=p.id and pm.left_at is null
                   and not exists (select 1 from attendance at where at.event_id=e.id and at.user_id=pm.user_id and at.status <> 'unmarked'))
                 and e.starts_at > now() - interval '14 days') as unmarked
         from pods p where p.id = any($1::uuid[])`, [ids]),
    cycle ? db.query(`select pod_id, is_late from pod_reports where cycle_id=$1 and pod_id = any($2::uuid[])`, [cycle.id, ids]) : Promise.resolve([]),
  ]);
  const c = new Map(counts.map((r) => [r.id, r]));
  const rep = new Map(reports.map((r) => [r.pod_id, r]));
  return (
    <>
      <PageHeader title="Рабочее пространство" description={ops ? 'Вы видите все активные Pod как Operations.' : 'Pod, которые вы ведёте как ментор.'} />
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card><Stat icon={Users} label="Активные Pod" value={pods.length}/></Card>
        <Card><Stat icon={ClipboardList} label="Открытые задания" value={counts.reduce((sum,x)=>sum+Number(x.open_asg),0)}/></Card>
        <Card><Stat icon={MessageCircleQuestion} label="Запросы помощи" value={counts.reduce((sum,x)=>sum+Number(x.help),0)}/></Card>
        <Card><Stat icon={CalendarCheck} label="Встречи без отметок" value={counts.reduce((sum,x)=>sum+Number(x.unmarked),0)}/></Card>
      </div>
      {cycle ? <p className="mb-5 rounded-2xl bg-mist-soft/70 px-4 py-3 text-sm">Идёт сбор недельных отчётов: срок — {formatDateTime(cycle.due_at)} (Астана).</p> : null}
      {pods.length ? (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pods.map((p) => {
            const x = c.get(p.id);
            const r = rep.get(p.id);
            return (
              <li key={p.id}>
                <Link href={`/app/mentor/${p.id}`} className="card card-pad group flex h-full flex-col hover:shadow-lift">
                  <div className="flex items-center justify-between gap-2"><ExamBadge exam={p.exam} />{cycle ? (r ? <Badge tone={r.is_late ? 'warning' : 'success'}>{r.is_late ? 'Отчёт: поздно' : 'Отчёт сдан'}</Badge> : <Badge tone="danger">Нет отчёта</Badge>) : null}</div>
                  <h2 className="mt-3 text-xl group-hover:text-forest">{p.name}</h2>
                  <p className="text-sm text-muted">{p.memberCount} {plural(p.memberCount, 'участник', 'участника', 'участников')}{p.mentor && ops ? ` · ${p.mentor.name}` : ''}{!p.mentor ? ' · без ментора' : ''}</p>
                  <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-mist-soft/60 p-2"><dt className="text-[0.68rem] text-subtle">Помощь</dt><dd className="tabular font-display text-lg font-extrabold">{x?.help ?? 0}</dd></div>
                    <div className="rounded-xl bg-mist-soft/60 p-2"><dt className="text-[0.68rem] text-subtle">Открытых заданий</dt><dd className="tabular font-display text-lg font-extrabold">{x?.open_asg ?? 0}</dd></div>
                    <div className="rounded-xl bg-mist-soft/60 p-2"><dt className="text-[0.68rem] text-subtle">Не отмечены</dt><dd className="tabular font-display text-lg font-extrabold">{x?.unmarked ?? 0}</dd></div>
                  </dl>
                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-sm font-semibold text-forest">Управлять Pod <ArrowUpRight className="size-4" aria-hidden /></div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState icon={Users} title="Нет активных Pod" />}
    </>
  );
}
