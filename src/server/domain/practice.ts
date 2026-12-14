import type { Queryable } from '../db/client';
import type { Actor, Exam } from '../authz';
import { AppError, forbidden, invalid, notFound } from '../errors';
import { rateLimit } from '../platform';
import { kzDayKey, dayDiff } from '@/lib/time';

export const PRACTICE_DAILY_LIMIT = 5;

/** What the client is allowed to see BEFORE answering: no correct index, no explanation. */
export interface PublicQuestion {
  versionId: string;
  stem: string;
  choices: string[];
  exam: string;
  section: string;
  topic: string;
}

export interface AnswerReveal {
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string | null;
}

function toPublic(r: { version_id: string; stem: string; choices: string[]; exam: string; section: string; topic: string }): PublicQuestion {
  return { versionId: r.version_id, stem: r.stem, choices: r.choices, exam: r.exam, section: r.section, topic: r.topic };
}

// ───────────── Question of the day ─────────────
export async function dailyQuestion(q: Queryable, a: Actor, exam: Exam) {
  const today = kzDayKey();
  const [row] = await q.query(
    `select s.id as schedule_id, qv.id as version_id, qv.stem, qv.choices, qv.correct_index, qv.explanation,
            qu.exam, qu.section, qu.topic
       from daily_question_schedule s
       join question_versions qv on qv.id = s.question_version_id
       join questions qu on qu.id = s.question_id
      where s.exam = $1 and s.publish_date = $2`,
    [exam, today],
  );
  if (!row) return { question: null, reveal: null, scheduleId: null };
  const [att] = await q.query(
    `select selected_index, is_correct from attempts where user_id = $1 and schedule_id = $2 and mode = 'daily'`,
    [a.id, row.schedule_id],
  );
  return {
    scheduleId: row.schedule_id as string,
    question: toPublic(row),
    reveal: att
      ? { selectedIndex: att.selected_index, correctIndex: row.correct_index, isCorrect: att.is_correct, explanation: row.explanation }
      : null,
  };
}

/** Only the first answer counts. Repeats/parallel tabs return the stored first result. */
export async function answerDaily(q: Queryable, a: Actor, scheduleId: string, selectedIndex: number): Promise<AnswerReveal & { first: boolean }> {
  const [s] = await q.query(
    `select s.*, qv.correct_index, qv.explanation, jsonb_array_length(qv.choices) as n, qu.exam, qu.section
       from daily_question_schedule s join question_versions qv on qv.id = s.question_version_id
       join questions qu on qu.id = s.question_id where s.id = $1`,
    [scheduleId],
  );
  if (!s) throw notFound('Вопрос не найден');
  if (s.publish_date !== kzDayKey()) throw invalid('Этот вопрос дня уже не активен');
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= s.n) throw invalid('Выберите вариант ответа');
  const inserted = await q.query(
    `insert into attempts (user_id, mode, question_version_id, exam, section, schedule_id, selected_index, is_correct, kz_day)
     values ($1,'daily',$2,$3,$4,$5,$6,$7,$8)
     on conflict (user_id, schedule_id) where mode = 'daily' do nothing returning id`,
    [a.id, s.question_version_id, s.exam, s.section, scheduleId, selectedIndex, selectedIndex === s.correct_index, kzDayKey()],
  );
  const [att] = await q.query(
    `select selected_index, is_correct from attempts where user_id=$1 and schedule_id=$2 and mode='daily'`, [a.id, scheduleId]);
  return {
    first: inserted.length === 1,
    selectedIndex: att.selected_index,
    correctIndex: s.correct_index,
    isCorrect: att.is_correct,
    explanation: s.explanation,
  };
}

/** Anonymous aggregate: share of each choice, no names. */
export async function dailyResults(q: Queryable, scheduleId: string) {
  const rows = await q.query<{ selected_index: number; n: number }>(
    `select selected_index, count(*)::int as n from attempts where schedule_id = $1 and mode='daily' group by selected_index`,
    [scheduleId],
  );
  const total = rows.reduce((s, r) => s + r.n, 0);
  return { total, byChoice: Object.fromEntries(rows.map((r) => [r.selected_index, r.n])) as Record<number, number> };
}

// ───────────── Random practice ─────────────
export async function practiceUsage(q: Queryable, userId: string) {
  const [u] = await q.query<{ used: number }>(`select used from practice_daily_usage where user_id=$1 and kz_day=$2`, [userId, kzDayKey()]);
  const used = u?.used ?? 0;
  return { used, remaining: Math.max(0, PRACTICE_DAILY_LIMIT - used), limit: PRACTICE_DAILY_LIMIT };
}

export async function practiceFilters(q: Queryable) {
  return q.query<{ exam: string; section: string; topic: string; difficulty:string|null; n: number }>(
    `select qu.exam, qu.section, qu.topic,qu.difficulty, count(*)::int as n from questions qu join content_banks b on b.id = qu.bank_id
      where b.kind = 'practice' and qu.deleted_at is null group by 1,2,3,4 order by 1,2,3,4`,
  );
}

/** Server picks the question; the client only receives a draw id + public fields. */
export async function drawPractice(q: Queryable, a: Actor, f: { exam: string; section?: string; topic?: string;difficulty?:string }) {
  await rateLimit(q, 'practice_draw', a.id, 60, 60);
  const usage = await practiceUsage(q, a.id);
  if (usage.remaining === 0) throw new AppError('LIMIT', 'На сегодня лимит из 5 ответов исчерпан. Новые ответы — завтра по времени Астаны.');
  await q.query(
    `update practice_draws set resolved_at = now(), resolution = 'skipped' where user_id = $1 and resolved_at is null`, [a.id]);
  const [row] = await q.query(
    `select qv.id as version_id, qv.stem, qv.choices, qu.exam, qu.section, qu.topic
       from questions qu join content_banks b on b.id = qu.bank_id and b.kind = 'practice'
       join question_versions qv on qv.question_id = qu.id and qv.version = qu.current_version
      where qu.deleted_at is null and ($1::text is null or qu.exam = $1)
        and ($2::text is null or qu.section = $2) and ($3::text is null or qu.topic = $3)
        and ($5::text is null or qu.difficulty=$5)
      order by (exists (select 1 from attempts at where at.user_id = $4 and at.question_version_id = qv.id)), random()
      limit 1`,
    [f.exam||null, f.section || null, f.topic || null, a.id,f.difficulty||null],
  );
  if (!row) throw notFound('По этим фильтрам пока нет вопросов');
  const [draw] = await q.query(
    `insert into practice_draws (user_id, question_version_id, exam, section, topic) values ($1,$2,$3,$4,$5) returning id`,
    [a.id, row.version_id, row.exam, row.section, row.topic],
  );
  return { drawId: draw.id as string, question: toPublic(row), usage };
}

/** Skipping does not consume the daily limit. */
export async function skipPractice(q: Queryable, a: Actor, drawId: string) {
  const r = await q.query(
    `update practice_draws set resolved_at = now(), resolution = 'skipped' where id=$1 and user_id=$2 and resolved_at is null returning id`,
    [drawId, a.id],
  );
  if (!r.length) throw invalid('Вопрос уже закрыт');
}

/**
 * Atomic: the draw row is locked, the daily counter is incremented with a
 * conditional upsert (used < 5) — parallel requests cannot exceed the limit.
 */
export async function answerPractice(q: Queryable, a: Actor, drawId: string, selectedIndex: number): Promise<AnswerReveal & { remaining: number }> {
  const [d] = await q.query(
    `select d.*, qv.correct_index, qv.explanation, jsonb_array_length(qv.choices) as n
       from practice_draws d join question_versions qv on qv.id = d.question_version_id
      where d.id = $1 for update of d`,
    [drawId],
  );
  if (!d) throw notFound('Вопрос не найден');
  if (d.user_id !== a.id) throw forbidden();
  if (d.resolved_at) {
    const [prev] = await q.query(`select selected_index, is_correct from attempts where draw_id=$1`, [drawId]);
    if (!prev) throw invalid('Этот вопрос был пропущен');
    const u = await practiceUsage(q, a.id);
    return { selectedIndex: prev.selected_index, correctIndex: d.correct_index, isCorrect: prev.is_correct, explanation: d.explanation, remaining: u.remaining };
  }
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= d.n) throw invalid('Выберите вариант ответа');
  const day = kzDayKey();
  const bumped = await q.query<{ used: number }>(
    `insert into practice_daily_usage (user_id, kz_day, used) values ($1, $2, 1)
     on conflict (user_id, kz_day) do update set used = practice_daily_usage.used + 1
       where practice_daily_usage.used < $3
     returning used`,
    [a.id, day, PRACTICE_DAILY_LIMIT],
  );
  if (!bumped.length) throw new AppError('LIMIT', 'На сегодня лимит из 5 ответов исчерпан.');
  const isCorrect = selectedIndex === d.correct_index;
  await q.query(
    `insert into attempts (user_id, mode, question_version_id, exam, section, draw_id, selected_index, is_correct, kz_day)
     values ($1,'practice',$2,$3,$4,$5,$6,$7,$8)`,
    [a.id, d.question_version_id, d.exam, d.section, drawId, selectedIndex, isCorrect, day],
  );
  await q.query(`update practice_draws set resolved_at = now(), resolution = 'answered' where id = $1`, [drawId]);
  return { selectedIndex, correctIndex: d.correct_index, isCorrect, explanation: d.explanation, remaining: PRACTICE_DAILY_LIMIT - bumped[0].used };
}

export async function openDraw(q: Queryable, a: Actor) {
  const [row] = await q.query(
    `select d.id as draw_id, qv.id as version_id, qv.stem, qv.choices, qu.exam, qu.section, qu.topic
       from practice_draws d join question_versions qv on qv.id = d.question_version_id join questions qu on qu.id = qv.question_id
      where d.user_id = $1 and d.resolved_at is null order by d.drawn_at desc limit 1`,
    [a.id],
  );
  return row ? { drawId: row.draw_id as string, question: toPublic(row) } : null;
}

// ───────────── Word of the day ─────────────
export async function wordOfTheDay(q: Queryable) {
  const today = kzDayKey();
  const [scheduled] = await q.query(
    `select * from vocabulary_entries where publish_date = $1 and deleted_at is null`, [today]);
  if (scheduled) return scheduled;
  // No explicit schedule for today: deterministic rotation over the active list.
  const all = await q.query(`select * from vocabulary_entries where deleted_at is null and publish_date is null order by created_at, id`);
  if (!all.length) return null;
  return all[Math.abs(dayDiff('2026-01-01', today)) % all.length];
}

export async function attemptHistory(q: Queryable, a: Actor, limit = 30) {
  return q.query(
    `select at.id, at.mode, at.exam, at.section, at.is_correct, at.answered_at, qv.stem
       from attempts at join question_versions qv on qv.id = at.question_version_id
      where at.user_id = $1 order by at.answered_at desc limit $2`,
    [a.id, limit],
  );
}

export async function mistakes(q: Queryable, a: Actor) {
  return q.query<{ attempt_id:string; selected_index:number; stem:string; choices:string[]; exam:string; section:string; topic:string }>(`
    with last_errors as (
      select distinct on(question_version_id) * from attempts where user_id=$1 and not is_correct
        order by question_version_id,answered_at desc,id desc
    )
    select at.id as attempt_id, at.selected_index, qv.stem,qv.choices,at.exam,at.section,qu.topic
      from last_errors at join question_versions qv on qv.id=at.question_version_id join questions qu on qu.id=qv.question_id
      left join mistake_reviews r on r.attempt_id=at.id
      where not coalesce(r.is_correct,false)
      order by at.answered_at desc limit 50`,[a.id]);
}

export async function reviewMistake(q: Queryable,a:Actor,attemptId:string,selectedIndex:number) {
  const [row]=await q.query(`select at.id,qv.correct_index,qv.explanation,jsonb_array_length(qv.choices) n
    from attempts at join question_versions qv on qv.id=at.question_version_id where at.id=$1 and at.user_id=$2 and not at.is_correct for update of at`,[attemptId,a.id]);
  if(!row) throw notFound('Вопрос не найден');
  if(!Number.isInteger(selectedIndex)||selectedIndex<0||selectedIndex>=row.n) throw invalid('Выберите вариант ответа');
  const isCorrect=selectedIndex===row.correct_index;
  await q.query(`insert into mistake_reviews(attempt_id,selected_index,is_correct) values($1,$2,$3)
    on conflict(attempt_id) do update set selected_index=excluded.selected_index,is_correct=excluded.is_correct,attempts_count=mistake_reviews.attempts_count+1,reviewed_at=now()`,[attemptId,selectedIndex,isCorrect]);
  return {selectedIndex,correctIndex:row.correct_index,isCorrect,explanation:row.explanation};
}

export async function saveWord(q: Queryable,a:Actor,wordId:string,save:boolean) {
  if(save) { const [w]=await q.query('select id from vocabulary_entries where id=$1 and deleted_at is null',[wordId]); if(!w) throw notFound('Слово не найдено');
    await q.query('insert into saved_words(user_id,word_id) values($1,$2) on conflict do nothing',[a.id,wordId]);
  } else await q.query('delete from saved_words where user_id=$1 and word_id=$2',[a.id,wordId]);
}
export async function flashcards(q:Queryable,a:Actor) {
  return q.query('select v.* from saved_words s join vocabulary_entries v on v.id=s.word_id where s.user_id=$1 and v.deleted_at is null order by s.created_at desc',[a.id]);
}
