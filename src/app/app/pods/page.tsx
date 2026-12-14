import Link from 'next/link';
import type { Metadata } from 'next';
import { Users, ArrowUpRight } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { podsForActor } from '@/server/domain/pods';
import { Avatar, Badge, EmptyState, ExamBadge, PageHeader } from '@/components/ui';
import { plural } from '@/lib/time';

export const metadata: Metadata = { title: 'Мои Pod' };
export const dynamic = 'force-dynamic';

export default async function PodsPage() {
  const { actor, db } = await pageCtx();
  const pods = await podsForActor(db, actor);
  return (
    <>
      <PageHeader title="Мои Pod" description="Учебные группы, в которых вы занимаетесь или которые ведёте." />
      {pods.length === 0 ? (
        <EmptyState icon={Users} title="Вы пока не состоите в Pod"
          text="Распределение по Pod делает команда Operations. Если вы ждёте больше недели — напишите в поддержку."
          action={<Link href="/app/help" className="btn btn-secondary">Написать в поддержку</Link>} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {pods.map((p) => (
            <li key={p.id}>
              <Link href={`/app/pods/${p.id}`} className="card card-pad group flex h-full flex-col transition-shadow duration-150 hover:shadow-lift">
                <div className="workspace-thumbnail -mx-3 -mt-3 mb-4 flex min-h-24 items-center justify-between gap-3 rounded-xl p-4">
                  <span className="font-display text-4xl font-extrabold tracking-tight">{p.exam}</span>
                  <Users className="size-9 opacity-60" aria-hidden />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <ExamBadge exam={p.exam} />
                  {p.myRole === 'mentor' ? <Badge tone="dark">Вы ментор</Badge> : p.archived ? <Badge tone="neutral">Архив</Badge> : null}
                </div>
                <h2 className="mt-3 text-xl group-hover:text-forest">{p.name}</h2>
                {p.description ? <p className="mt-1 line-clamp-2 text-sm text-muted">{p.description}</p> : null}
                <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-sm">
                  {p.mentor ? (
                    <span className="flex min-w-0 items-center gap-2"><Avatar name={p.mentor.name} url={p.mentor.avatarUrl} size={28} /><span className="truncate">{p.mentor.name}</span></span>
                  ) : <span className="text-subtle">Ментор не назначен</span>}
                  <span className="tabular shrink-0 text-subtle">{p.memberCount} {plural(p.memberCount, 'участник', 'участника', 'участников')}</span>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-sm font-semibold text-forest">Открыть Pod <ArrowUpRight className="size-4" aria-hidden /></div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
