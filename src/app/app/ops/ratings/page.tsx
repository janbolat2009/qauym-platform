import { redirect } from 'next/navigation';
import { staffCtx } from '@/server/page';
import { can } from '@/server/authz';

export default async function OpsRatings() {
  await staffCtx(a=>can(a,'ops.ratings.manage'));
  redirect('/app/leaderboard');
}
