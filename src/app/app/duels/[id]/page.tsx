import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { DUEL, matchState } from '@/server/domain/duels';
import { DuelMatch } from '@/components/duel';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Дуэль' };
export const dynamic = 'force-dynamic';

export default async function DuelPage({ params }: PageProps<'/app/duels/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  // matchState stamps shown_at for the current question, so it runs in a transaction
  const state = await orNotFound(db.tx((q) => matchState(q, actor, id)));
  const them = state.match.me === 'player1' ? state.match.p2Name : state.match.p1Name;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={`${state.match.exam} · ${state.match.section}`} title={`Дуэль с ${them}`} back={{ href: '/app/duels', label: 'Дуэли' }} />
      <DuelMatch initial={JSON.parse(JSON.stringify(state))} total={DUEL.questions} />
    </div>
  );
}
