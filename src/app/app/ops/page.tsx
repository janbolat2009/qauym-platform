import Link from 'next/link';
import type { Metadata } from 'next';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { isOps, canInspectPods } from '@/server/authz';
import { podsForActor } from '@/server/domain/pods';
import { currentCycle } from '@/server/domain/reports';
import { bankCounts } from '@/server/domain/banks';
import { OpsTabs } from '@/components/ops-tabs';
import { Badge, Card, ExamBadge, PageHeader, Stat } from '@/components/ui';
import { formatDateTime, kzDayKey, plural } from '@/lib/time';

export const metadata: Metadata = { title: 'Operations' };
export const dynamic = 'force-dynamic';

export default async function OpsHome() {
  const { actor, db } = await staffCtx(canInspectPods);
  const admin = isOps(actor);
  const today = kzDayKey();
  const [pods, cycle, banks, [m], dailyGaps] = await Promise.all([
    podsForActor(db, actor, { all: true }),
    currentCycle(db),
    admin ? bankCounts(db) : Promise.resolve([]),
    db.query(
      `select (select count(*)::int from profiles where onboarded_at is not null and is_demo=$1) as people,
              (select count(*)::int from profiles p where onboarded_at is not null and p.is_demo=$1
                 and not exists (select 1 from pod_memberships pm where pm.user_id=p.id and pm.left_at is null)
                 and not exists (select 1 from mentor_assignments ma where ma.mentor_id=p.id and ma.ended_at is null)
                 and not exists (select 1 from organization_role_assignments r where r.user_id=p.id and r.revoked_at is null and r.role in ('operations_admin','ceo','support_agent'))) as without_pod,
              (select count(*)::int from pod_feedback where archived_at is null) as feedback,
              (select count(*)::int from help_requests where status='open') as help_open,
              (select count(*)::int from support_tickets where status <> 'resolved' and queue='operations') as tickets`, [actor.isDemo]),
    db.query<{ exam: string; scheduled: number }>(
      `select e.exam, (select count(*)::int from daily_question_schedule s where s.exam=e.exam and s.publish_date between $1::date and $1::date + 6) as scheduled
         from unnest(array['SAT','IELTS','AP','NUET']) as e(exam)`, [today]),
  ]);
  const active = pods.filter((p) => !p.archived);
  const noMentor = active.filter((p) => !p.mentor);
  const submitted = cycle ? (await db.query(`select count(*)::int as n from pod_reports where cycle_id=$1`, [cycle.id]))[0].n : 0;

  return (
    <>
      <PageHeader title={admin ? "Admin" : "Support Agent"} description={admin ? "Управление Pod, контентом и ролями." : "Анализ Pod, распределение участников и обращения."} />
      <OpsTabs limited={!admin} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat className="card card-pad" label="Активных Pod" value={active.length} hint={noMentor.length ? `${noMentor.length} без ментора` : 'у всех есть ментор'} />
        <Stat className="card card-pad" label="Пользователей" value={m.people} hint={<Link className="link" href="/app/ops/people?view=unassigned">{m.without_pod} без Pod</Link>} />
        <Stat className="card card-pad" label="Новых отзывов" value={m.feedback} hint="видны только Operations" />
        <Stat className="card card-pad" label="Открытых обращений" value={m.tickets} hint={`помощь в Pod: ${m.help_open}`} />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card as="section" aria-labelledby="att">
          <h2 id="att" className="text-lg">Требует внимания</h2>
          <ul className="mt-3 grid gap-2 text-sm">
            {noMentor.map((p) => (
              <li key={p.id} className="flex items-center gap-2"><AlertTriangle className="size-4 text-warning" aria-hidden /><Link className="link" href={`/app/ops/pods/${p.id}`}>{p.name}</Link> — нет ментора</li>
            ))}
            {admin && dailyGaps.filter((d) => d.scheduled < 7).map((d) => (
              <li key={d.exam} className="flex items-center gap-2"><AlertTriangle className="size-4 text-warning" aria-hidden />Вопрос дня {d.exam}: запланировано {d.scheduled} из 7 ближайших дней — <Link className="link" href="/app/ops/schedule">заполнить</Link></li>
            ))}
            {cycle && submitted < active.length ? (
              <li className="flex items-center gap-2"><AlertTriangle className="size-4 text-warning" aria-hidden />Отчёты: сдано {submitted} из {active.length}, срок {formatDateTime(cycle.due_at)} — <Link className="link" href="/app/ops/reports">открыть</Link></li>
            ) : null}
            {!noMentor.length && (!admin || dailyGaps.every((d) => d.scheduled >= 7)) && (!cycle || submitted >= active.length) ? <li className="text-muted">Всё в порядке.</li> : null}
          </ul>
        </Card>
        {admin ? <Card as="section" aria-labelledby="banks">
          <div className="flex items-center justify-between"><h2 id="banks" className="text-lg">Банки</h2><Link className="link text-sm" href="/app/ops/banks">Управлять</Link></div>
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {banks.map((b) => (
              <li key={b.kind}><Link href={`/app/ops/banks/${b.kind}`} className="flex items-center justify-between rounded-xl bg-mist-soft/60 px-3 py-2.5 text-sm hover:bg-mist-soft"><span>{b.title}</span><span className="tabular font-display text-lg font-extrabold">{b.n}</span></Link></li>
            ))}
          </ul>
        </Card> : <Card><h2 className="text-lg">Рабочие действия</h2><div className="mt-4 grid gap-2"><Link className="btn btn-secondary" href="/app/ops/pods">Распределить участников</Link><Link className="btn btn-secondary" href="/app/support">Обращения</Link><Link className="btn btn-secondary" href="/app/ops/reports">Недельные отчёты</Link></div></Card>}
      </div>

      <section aria-labelledby="pods" className="mt-8">
        <div className="mb-3 flex items-center justify-between"><h2 id="pods" className="text-xl">Активные Pod</h2><Link href="/app/ops/pods" className="link text-sm">Все Pod</Link></div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {active.map((p) => (
            <li key={p.id}>
              <Link href={`/app/ops/pods/${p.id}`} className="card card-pad group flex items-center justify-between gap-3 hover:shadow-lift">
                <span>
                  <span className="flex items-center gap-2"><ExamBadge exam={p.exam} /><span className="font-semibold group-hover:text-forest">{p.name}</span></span>
                  <span className="mt-1 block text-sm text-muted">{p.memberCount} {plural(p.memberCount, 'участник', 'участника', 'участников')} · {p.mentor ? p.mentor.name : <Badge tone="warning">без ментора</Badge>}</span>
                </span>
                <ArrowRight className="size-4 text-subtle" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
