import 'server-only';
import { z } from 'zod';
import { withRls, type Queryable } from '../db/client';
import { assertCan, can, type Actor } from '../authz';
import { conflict, forbidden, invalid, isUniqueViolation, notFound } from '../errors';
import { audit, notify } from '../platform';
import { parse, text } from '../validation';

/*
 * Programs (study cohorts, camps, courses) and applications to them.
 * Writes run under row-level security as the acting person; the server checks capabilities first.
 */

export const PROGRAM_STATUS = { draft: 'Черновик', open: 'Идёт набор', active: 'Идёт', completed: 'Завершена', archived: 'В архиве' } as const;
export const APPLICATION_STATUS = { submitted: 'На рассмотрении', accepted: 'Принята', rejected: 'Отклонена', withdrawn: 'Отозвана' } as const;

export const canManagePrograms = (a: Actor) => can(a, 'programs.manage');
const canSeeDrafts = (a: Actor) => can(a, 'programs.manage') || can(a, 'programs.view_all');

export async function listPrograms(q: Queryable, a: Actor) {
  return q.query(
    `select pr.id, pr.title, pr.summary, pr.exam, pr.status, pr.cover_url, pr.starts_on::text, pr.ends_on::text, pr.capacity,
            pr.accepts_applications, d.name as dept_name,
            (select count(*)::int from applications ap where ap.program_id = pr.id and ap.status = 'accepted') as accepted,
            (select status from applications ap where ap.program_id = pr.id and ap.user_id = $1 order by ap.created_at desc limit 1) as my_application
       from programs pr left join departments d on d.id = pr.department_id
      where pr.status <> 'archived' and (pr.status <> 'draft' or $2)
      order by case pr.status when 'open' then 0 when 'active' then 1 when 'draft' then 2 else 3 end, pr.starts_on nulls last`,
    [a.id, canSeeDrafts(a)]);
}

export async function getProgram(q: Queryable, a: Actor, id: string) {
  const [p] = await q.query(
    `select pr.*, pr.starts_on::text as starts_on, pr.ends_on::text as ends_on, d.name as dept_name, c.display_name as creator,
            (select count(*)::int from applications ap where ap.program_id = pr.id and ap.status = 'accepted') as accepted,
            (select count(*)::int from applications ap where ap.program_id = pr.id and ap.status = 'submitted') as pending
       from programs pr left join departments d on d.id = pr.department_id left join profiles c on c.id = pr.created_by
      where pr.id = $1`, [id]);
  if (!p || (p.status === 'draft' && !canSeeDrafts(a))) throw notFound('Программа не найдена');
  const [mine] = await q.query(
    `select id, status, motivation, decision_note, created_at from applications where program_id = $1 and user_id = $2
      order by created_at desc limit 1`, [id, a.id]);
  const applications = canManagePrograms(a) || can(a, 'programs.view_all')
    ? await q.query(
      `select ap.id, ap.status, ap.motivation, ap.decision_note, ap.created_at, ap.reviewed_at, u.id as user_id, u.display_name, u.avatar_url,
              r.display_name as reviewer
         from applications ap join profiles u on u.id = ap.user_id left join profiles r on r.id = ap.reviewed_by
        where ap.program_id = $1 order by (ap.status = 'submitted') desc, ap.created_at`, [id])
    : [];
  const pods = await q.query(`select id, exam, number from pods where program_id = $1 and archived_at is null order by number`, [id]);
  return { program: p, mine: mine ?? null, applications, pods, canManage: canManagePrograms(a) };
}

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Некорректная дата').optional().or(z.literal(''));
const programSchema = z.object({
  title: text(2, 160, 'Название'),
  summary: z.string().trim().max(300, 'Кратко: до 300 символов').default(''),
  description: z.string().trim().max(8000, 'Описание: до 8000 символов').default(''),
  exam: z.enum(['SAT', 'IELTS', 'AP', 'NUET']).optional().or(z.literal('')),
  status: z.enum(['draft', 'open', 'active', 'completed', 'archived']).default('draft'),
  startsOn: dateStr,
  endsOn: dateStr,
  capacity: z.number().int().positive('Мест: больше нуля').optional(),
  acceptsApplications: z.boolean().default(false),
});

async function rlsOne<T extends Record<string, unknown>>(q: Queryable, a: Actor, sql: string, params: unknown[]): Promise<T> {
  const rows = await withRls(q, a.id, () => q.query<T>(sql, params));
  if (!rows[0]) throw forbidden('Недостаточно прав');
  return rows[0];
}

export async function createProgram(q: Queryable, a: Actor, input: z.input<typeof programSchema>) {
  assertCan(a, 'programs.manage');
  const p = parse(programSchema, input);
  if (p.startsOn && p.endsOn && p.endsOn < p.startsOn) throw invalid('Окончание раньше начала');
  const [ops] = await q.query<{ id: string }>(`select id from departments where slug = 'operations_programs'`);
  const row = await rlsOne<{ id: string }>(q, a,
    `insert into programs (title, summary, description, exam, status, starts_on, ends_on, capacity, accepts_applications, department_id, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
    [p.title, p.summary, p.description, p.exam || null, p.status, p.startsOn || null, p.endsOn || null, p.capacity ?? null,
      p.acceptsApplications, ops?.id ?? null, a.id]);
  await audit(q, a.id, 'program.create', { type: 'program', id: row.id }, { title: p.title, status: p.status });
  return row.id;
}

export async function updateProgram(q: Queryable, a: Actor, id: string, input: z.input<typeof programSchema>) {
  assertCan(a, 'programs.manage');
  const p = parse(programSchema, input);
  if (p.startsOn && p.endsOn && p.endsOn < p.startsOn) throw invalid('Окончание раньше начала');
  await rlsOne(q, a,
    `update programs set title = $2, summary = $3, description = $4, exam = $5, status = $6, starts_on = $7, ends_on = $8,
            capacity = $9, accepts_applications = $10, updated_at = now() where id = $1 returning id`,
    [id, p.title, p.summary, p.description, p.exam || null, p.status, p.startsOn || null, p.endsOn || null, p.capacity ?? null, p.acceptsApplications]);
  await audit(q, a.id, 'program.update', { type: 'program', id }, { title: p.title, status: p.status });
}

export async function applyToProgram(q: Queryable, a: Actor, programId: string, motivation: string) {
  const m = parse(text(20, 2000, 'Мотивация'), motivation);
  const [p] = await q.query(`select title, status, accepts_applications from programs where id = $1`, [programId]);
  if (!p) throw notFound('Программа не найдена');
  if (!p.accepts_applications || !['open', 'active'].includes(p.status)) throw invalid('Набор в эту программу закрыт');
  try {
    const row = await rlsOne<{ id: string }>(q, a,
      `insert into applications (program_id, user_id, motivation) values ($1, $2, $3) returning id`, [programId, a.id, m]);
    await audit(q, a.id, 'application.submit', { type: 'program', id: programId }, { applicationId: row.id });
    return row.id;
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict('Вы уже подали заявку в эту программу');
    throw e;
  }
}

export async function withdrawApplication(q: Queryable, a: Actor, applicationId: string) {
  const row = await rlsOne<{ program_id: string }>(q, a,
    `update applications set status = 'withdrawn', updated_at = now() where id = $1 and user_id = $2 and status = 'submitted' returning program_id`,
    [applicationId, a.id]);
  await audit(q, a.id, 'application.withdraw', { type: 'program', id: row.program_id }, { applicationId });
  return row.program_id;
}

export async function decideApplication(q: Queryable, a: Actor, applicationId: string, decision: string, note: string) {
  assertCan(a, 'applications.review');
  if (decision !== 'accepted' && decision !== 'rejected') throw invalid('Неизвестное решение');
  const n = parse(z.string().trim().max(1000, 'Комментарий: до 1000 символов'), note);
  const row = await rlsOne<{ program_id: string; user_id: string }>(q, a,
    `update applications set status = $2, decision_note = nullif($3, ''), reviewed_by = $4, reviewed_at = now(), updated_at = now()
      where id = $1 and status = 'submitted' returning program_id, user_id`, [applicationId, decision, n, a.id]);
  const [p] = await q.query<{ title: string }>(`select title from programs where id = $1`, [row.program_id]);
  await audit(q, a.id, `application.${decision}`, { type: 'program', id: row.program_id }, { applicationId, userId: row.user_id });
  await notify(q, [row.user_id], {
    kind: 'application_decision',
    title: decision === 'accepted' ? `Заявка принята: ${p?.title ?? 'программа'}` : `Заявка отклонена: ${p?.title ?? 'программа'}`,
    body: n, link: `/app/programs/${row.program_id}`,
  });
  return row.program_id;
}
