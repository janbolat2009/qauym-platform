import { notFound, redirect } from 'next/navigation';
import { meetingJoinTarget } from '@/server/domain/events';
import { isUuid, orNotFound, pageCtx } from '@/server/page';

export const dynamic = 'force-dynamic';

/** "Join" from a Telegram reminder: checks the session and access, then opens the call. */
export async function GET(_req: Request, ctx: RouteContext<'/app/calendar/[id]/join'>) {
  const { id } = await ctx.params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  redirect(await orNotFound(meetingJoinTarget(db, actor, id)));
}
