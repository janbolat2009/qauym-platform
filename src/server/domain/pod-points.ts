import { assertCanManagePod, assertCanViewPod, type Actor } from '../authz';
import type { Queryable } from '../db/client';
import { invalid, notFound } from '../errors';
import { audit } from '../platform';
import { z } from 'zod';

export async function podPoints(q: Queryable, a: Actor, podId: string) {
  assertCanViewPod(a, podId);
  return q.query<{ user_id: string; display_name: string; avatar_url: string | null; points: number }>(`
    select m.user_id, p.display_name, p.avatar_url, coalesce(sum(l.points),0)::int as points
      from pod_memberships m join profiles p on p.id=m.user_id
      left join pod_points l on l.pod_id=m.pod_id and l.user_id=m.user_id
     where m.pod_id=$1 and m.left_at is null
     group by m.user_id,p.display_name,p.avatar_url order by points desc,p.display_name,m.user_id`, [podId]);
}

export async function myPointHistory(q: Queryable, a: Actor, podId: string) {
  assertCanViewPod(a, podId);
  return q.query(`select points, reason, created_at from pod_points where pod_id=$1 and user_id=$2 order by created_at desc limit 50`, [podId,a.id]);
}

export async function awardPodPoints(q: Queryable, a: Actor, podId: string, input: { id: string; userId: string; points: number; reason: string }) {
  assertCanManagePod(a, podId);
  const parsed = z.object({ id:z.string().uuid(), userId:z.string().uuid(), points:z.number().int().min(1).max(1000), reason:z.string().trim().min(1).max(400) }).safeParse(input);
  if (!parsed.success) throw invalid('Укажите участника, количество баллов (1–1000) и причину');
  const d = parsed.data;
  const [member] = await q.query(`select m.user_id from pod_memberships m join pods p on p.id=m.pod_id where m.pod_id=$1 and m.user_id=$2 and m.left_at is null and p.archived_at is null for update of m`, [podId,d.userId]);
  if (!member) throw notFound('Участник не найден в активной группе');
  const inserted = await q.query(`insert into pod_points (id,pod_id,user_id,awarded_by,points,reason) values ($1,$2,$3,$4,$5,$6) on conflict (id) do nothing returning id`, [d.id,podId,d.userId,a.id,d.points,d.reason]);
  if (inserted.length) await audit(q,a.id,'pod.points.award',{type:'pod',id:podId},{userId:d.userId,points:d.points,reason:d.reason});
}
