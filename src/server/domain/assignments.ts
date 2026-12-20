import { z } from 'zod';
import type { Queryable } from '../db/client';
import { assertCanManagePod, assertCanViewPod, canManagePod, type Actor } from '../authz';
import { AppError, forbidden, invalid, notFound } from '../errors';
import { audit, cancelJobs, notify, rateLimit, scheduleJob } from '../platform';
import { parse, safeHttpUrl, text } from '../validation';
import { kzWeekStart, parseKzLocal } from '@/lib/time';
import { podName } from './pods';

export type SubmissionStatus = 'on_time' | 'late' | 'pending' | 'overdue' | 'closed_missing';

export const STATUS_LABELS: Record<SubmissionStatus, string> = {
  on_time: 'Сдано вовремя',
  late: 'Сдано поздно',
  pending: 'Ожидает сдачи',
  overdue: 'Просрочено',
  closed_missing: 'Приём закрыт',
};

/** Pure status rule, evaluated with SERVER time. */
export function submissionStatus(input: {
  dueAt: Date;
  closed: boolean;
  submission: { isLate: boolean } | null;
  now?: Date;
}): SubmissionStatus {
  const now = input.now ?? new Date();
  if (input.submission) return input.submission.isLate ? 'late' : 'on_time';
  if (input.closed) return 'closed_missing';
  return now > input.dueAt ? 'overdue' : 'pending';
}

const materialsSchema = z.array(z.object({ label: z.string().trim().min(1).max(120), url: z.string() })).max(10);

// ───────────── Weekly plans ─────────────
export async function savePlan(
  q: Queryable, a: Actor,
  input: { podId: string; weekStart: string; title: string; body: string; publish: boolean },
) {
  assertCanManagePod(a, input.podId);
  const d = parse(z.object({
    podId: z.string().uuid(),
    weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    title: text(1, 160, 'Название'),
    body: z.string().max(8000, 'План: максимум 8000 символов'),
    publish: z.boolean(),
  }), input);
  if (kzWeekStart(d.weekStart) !== d.weekStart) throw invalid('Неделя должна начинаться с понедельника');
  const [plan] = await q.query(
    `insert into weekly_plans (pod_id, week_start, title, body, status, published_at, author_id)
     values ($1, $2, $3, $4, case when $5 then 'published' else 'draft' end, case when $5 then now() end, $6)
     on conflict (pod_id, week_start) do update set
       title = excluded.title, body = excluded.body, author_id = excluded.author_id, updated_at = now(),
       status = case when $5 then 'published' else weekly_plans.status end,
       published_at = case when $5 and weekly_plans.published_at is null then now() else weekly_plans.published_at end
     returning *`,
    [d.podId, d.weekStart, d.title, d.body, d.publish, a.id],
  );
  if (d.publish) {
    const members = await q.query<{ user_id: string }>(`select user_id from pod_memberships where pod_id=$1 and left_at is null`, [d.podId]);
    await notify(q, members.map((m) => m.user_id), {
      kind: 'plan_published', title: `Опубликован план недели: ${d.title}`, link: `/app/pods/${d.podId}`,
      dedupeKey: `plan:${plan.id}:${plan.updated_at instanceof Date ? plan.updated_at.toISOString() : plan.updated_at}`,
    });
  }
  await audit(q, a.id, d.publish ? 'plan.publish' : 'plan.save_draft', { type: 'weekly_plan', id: plan.id });
  return plan;
}

/** Drafts are visible only to people who manage the Pod. */
export async function plansForPod(q: Queryable, a: Actor, podId: string) {
  assertCanViewPod(a, podId);
  const manage = canManagePod(a, podId);
  return q.query(
    `select * from weekly_plans where pod_id = $1 ${manage ? '' : "and status = 'published'"} order by week_start desc limit 20`,
    [podId],
  );
}

// ───────────── Assignments ─────────────
export async function issueAssignment(
  q: Queryable, a: Actor,
  input: { podId: string; title: string; description: string; dueLocal: string; materials?: { label: string; url: string }[] },
) {
  assertCanManagePod(a, input.podId);
  const d = parse(z.object({
    podId: z.string().uuid(),
    title: text(1, 160, 'Название'),
    description: z.string().trim().max(8000),
    dueLocal: z.string(),
    materials: materialsSchema.optional(),
  }), input);
  const due = parseKzLocal(d.dueLocal);
  if (!due) throw invalid('Укажите срок сдачи');
  if (due.getTime() < Date.now() + 5 * 60_000) throw invalid('Срок сдачи должен быть в будущем');
  const materials = (d.materials ?? []).map((m) => ({ label: m.label, url: safeHttpUrl(m.url, { field: 'Материал' }) }));
  const [pod] = await q.query(`select * from pods where id = $1 and archived_at is null`, [d.podId]);
  if (!pod) throw notFound('Pod не найден');
  const weekStart = kzWeekStart(due);
  const [plan] = await q.query(`select id from weekly_plans where pod_id=$1 and week_start=$2`, [d.podId, weekStart]);
  const [asg] = await q.query(
    `insert into assignments (pod_id, weekly_plan_id, title, description, due_at, materials, created_by)
     values ($1,$2,$3,$4,$5::timestamptz,$6::jsonb,$7) returning *`,
    [d.podId, plan?.id ?? null, d.title, d.description, due.toISOString(), JSON.stringify(materials), a.id],
  );
  // Recipients are frozen NOW: members who join later never inherit this deadline.
  const recipients = await q.query<{ user_id: string }>(
    `insert into assignment_recipients (assignment_id, user_id)
     select $1, user_id from pod_memberships where pod_id = $2 and left_at is null
     returning user_id`,
    [asg.id, d.podId],
  );
  const reminderAt = new Date(due.getTime() - 24 * 3600_000);
  if (reminderAt.getTime() > Date.now()) {
    await scheduleJob(q, { kind: 'assignment_reminder', runAt: reminderAt, key: `assignment_reminder:${asg.id}`, refType: 'assignment', refId: asg.id });
  }
  await notify(q, recipients.map((r) => r.user_id), {
    kind: 'assignment_new', title: `Новое задание: ${d.title}`, body: podName(pod), link: `/app/assignments/${asg.id}`,
    dedupeKey: `assignment_new:${asg.id}`,
  });
  await audit(q, a.id, 'assignment.issue', { type: 'assignment', id: asg.id }, { podId: d.podId, recipients: recipients.length });
  return { assignment: asg, recipientCount: recipients.length };
}

export async function closeAssignment(q: Queryable, a: Actor, assignmentId: string) {
  const [asg] = await q.query(`select * from assignments where id = $1`, [assignmentId]);
  if (!asg) throw notFound('Задание не найдено');
  assertCanManagePod(a, asg.pod_id);
  if (asg.status === 'closed') return asg;
  const [closed] = await q.query(
    `update assignments set status='closed', closed_at=now(), closed_by=$2 where id=$1 and status='open' returning *`,
    [assignmentId, a.id],
  );
  await cancelJobs(q, 'assignment', assignmentId); // future reminders stop
  await audit(q, a.id, 'assignment.close', { type: 'assignment', id: assignmentId });
  return closed ?? asg;
}

export interface MyAssignment {
  id: string; title: string; podId: string; podName: string; dueAt: Date; closed: boolean;
  status: SubmissionStatus; submittedAt: Date | null;
}

/** Only assignments where the actor is a frozen recipient. History survives Pod transfers. */
export async function myAssignments(q: Queryable, a: Actor, opts: { podId?: string; limit?: number } = {}): Promise<MyAssignment[]> {
  const rows = await q.query(
    `select asg.id, asg.title, asg.pod_id, asg.due_at, asg.status, p.exam, p.number,
            s.submitted_at, s.is_late
       from assignment_recipients r
       join assignments asg on asg.id = r.assignment_id
       join pods p on p.id = asg.pod_id
       left join submissions s on s.assignment_id = r.assignment_id and s.user_id = r.user_id
      where r.user_id = $1 and ($2::uuid is null or asg.pod_id = $2)
      order by asg.due_at desc limit $3`,
    [a.id, opts.podId ?? null, opts.limit ?? 200],
  );
  const now = new Date();
  return rows.map((r) => ({
    id: r.id, title: r.title, podId: r.pod_id, podName: podName(r), dueAt: r.due_at, closed: r.status === 'closed',
    submittedAt: r.submitted_at,
    status: submissionStatus({ dueAt: r.due_at, closed: r.status === 'closed', submission: r.submitted_at ? { isLate: r.is_late } : null, now }),
  }));
}

export async function openAssignmentCount(q: Queryable, userId: string): Promise<number> {
  const [row] = await q.query<{ count: number }>(
    `select count(*)::int as count
       from assignment_recipients r join assignments a on a.id=r.assignment_id
      where r.user_id=$1 and a.status<>'closed'
        and not exists (select 1 from submissions s where s.assignment_id=a.id and s.user_id=r.user_id)`,
    [userId]);
  return row.count;
}

export async function getAssignment(q: Queryable, a: Actor, id: string) {
  const [asg] = await q.query(
    `select asg.*, p.exam, p.number from assignments asg join pods p on p.id = asg.pod_id where asg.id = $1`, [id]);
  if (!asg) throw notFound('Задание не найдено');
  const [recipient] = await q.query(`select 1 from assignment_recipients where assignment_id=$1 and user_id=$2`, [id, a.id]);
  const manage = canManagePod(a, asg.pod_id);
  if (!recipient && !manage) throw forbidden('Это задание выдано другим участникам');
  const [sub] = recipient
    ? await q.query(`select * from submissions where assignment_id=$1 and user_id=$2`, [id, a.id])
    : [];
  return {
    assignment: { ...asg, podName: podName(asg) },
    isRecipient: Boolean(recipient),
    canManage: manage,
    submission: sub ?? null,
    status: recipient
      ? submissionStatus({ dueAt: asg.due_at, closed: asg.status === 'closed', submission: sub ? { isLate: sub.is_late } : null })
      : null,
  };
}

/** Submit or update work. Lateness and closure are decided by the database clock. */
export async function submitWork(
  q: Queryable, a: Actor,
  input: { assignmentId: string; content: string; linkUrl?: string; needsHelp?: boolean },
) {
  const d = parse(z.object({
    assignmentId: z.string().uuid(),
    content: z.string().trim().max(10000, 'Ответ: максимум 10 000 символов'),
    linkUrl: z.string().trim().max(2000).optional(),
    needsHelp: z.boolean().optional(),
  }), input);
  const link = d.linkUrl ? safeHttpUrl(d.linkUrl, { field: 'Ссылка на работу' }) : null;
  if (!d.content && !link) throw invalid('Добавьте текст ответа или ссылку на работу');
  await rateLimit(q, 'submission', a.id, 20, 60);
  const [asg] = await q.query(`select * from assignments where id = $1 for update`, [d.assignmentId]);
  if (!asg) throw notFound('Задание не найдено');
  const [rec] = await q.query(`select 1 from assignment_recipients where assignment_id=$1 and user_id=$2`, [d.assignmentId, a.id]);
  if (!rec) throw forbidden('Это задание не выдано вам');
  if (asg.status === 'closed') throw new AppError('CLOSED', 'Приём работ закрыт — изменения больше не принимаются');
  const [sub] = await q.query(
    `insert into submissions (assignment_id, user_id, content, link_url, needs_help, is_late)
     values ($1, $2, $3, $4, $5, now() > $6::timestamptz)
     on conflict (assignment_id, user_id) do update set
       content = excluded.content, link_url = excluded.link_url,
       needs_help = submissions.needs_help or excluded.needs_help,
       submitted_at = now(), is_late = now() > $6::timestamptz, version = submissions.version + 1
     returning *`,
    [d.assignmentId, a.id, d.content, link, Boolean(d.needsHelp), new Date(asg.due_at).toISOString()],
  );
  await q.query(
    `insert into submission_versions (submission_id, version, content, link_url, is_late) values ($1,$2,$3,$4,$5)`,
    [sub.id, sub.version, sub.content, sub.link_url, sub.is_late],
  );
  if (d.needsHelp) {
    await q.query(
      `insert into help_requests (pod_id, user_id, assignment_id, description)
       select $1, $2, $3, $4 where not exists (
         select 1 from help_requests where assignment_id = $3 and user_id = $2 and status = 'open')`,
      [asg.pod_id, a.id, asg.id, `Нужна помощь по заданию «${asg.title}»`],
    );
    const [m] = await q.query(`select mentor_id from mentor_assignments where pod_id=$1 and ended_at is null`, [asg.pod_id]);
    if (m) await notify(q, [m.mentor_id], { kind: 'help_request', title: `Запрос помощи: ${asg.title}`, link: `/app/mentor/${asg.pod_id}?tab=help` });
  }
  return sub;
}

/** Mentor / Operations view of one assignment: every frozen recipient with a computed status. */
export async function assignmentBoard(q: Queryable, a: Actor, assignmentId: string) {
  const [asg] = await q.query(`select * from assignments where id = $1`, [assignmentId]);
  if (!asg) throw notFound('Задание не найдено');
  assertCanManagePod(a, asg.pod_id);
  const rows = await q.query(
    `select r.user_id, pr.display_name, s.id as submission_id, s.content, s.link_url, s.submitted_at,
            s.is_late, s.version, s.needs_help
       from assignment_recipients r join profiles pr on pr.id = r.user_id
       left join submissions s on s.assignment_id = r.assignment_id and s.user_id = r.user_id
      where r.assignment_id = $1 order by pr.display_name`,
    [assignmentId],
  );
  const now = new Date();
  return {
    assignment: asg,
    rows: rows.map((r) => ({
      ...r,
      status: submissionStatus({ dueAt: asg.due_at, closed: asg.status === 'closed', submission: r.submission_id ? { isLate: r.is_late } : null, now }),
    })),
  };
}

export async function podAssignments(q: Queryable, a: Actor, podId: string) {
  assertCanManagePod(a, podId);
  return q.query(
    `select asg.*,
            (select count(*)::int from assignment_recipients r where r.assignment_id = asg.id) as recipients,
            (select count(*)::int from submissions s where s.assignment_id = asg.id) as submitted,
            (select count(*)::int from submissions s where s.assignment_id = asg.id and s.is_late) as late
       from assignments asg where asg.pod_id = $1 order by asg.due_at desc limit 100`,
    [podId],
  );
}
