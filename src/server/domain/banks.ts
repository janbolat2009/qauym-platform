import ExcelJS from 'exceljs';
import type { Queryable } from '../db/client';
import { assertCan, EXAMS, type Actor } from '../authz';
import { conflict, invalid, notFound } from '../errors';
import { audit } from '../platform';
import { kzDayKey } from '@/lib/time';

export type BankKind = 'daily' | 'practice' | 'duel' | 'vocabulary';
export const BANK_KINDS: BankKind[] = ['daily', 'practice', 'duel', 'vocabulary'];
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 1000;

const Q_COLUMNS = ['exam', 'section', 'topic', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f', 'correct', 'explanation', 'difficulty'] as const;
const V_COLUMNS = ['word', 'pronunciation', 'part_of_speech', 'definition', 'example', 'publish_date', 'translation'] as const;
export const columnsFor = (kind: BankKind) => (kind === 'vocabulary' ? V_COLUMNS : Q_COLUMNS) as readonly string[];

export interface ImportRow {
  row: number;
  data: Record<string, string>;
  errors: string[];
  excluded: boolean;
  /** Columns that held a formula in the uploaded file; cleared when the cell is fixed by hand. */
  formulaCols?: string[];
}

/** Neutralises spreadsheet formula injection in exported text cells. */
export function safeCell(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  const s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export async function bankByKind(q: Queryable, kind: BankKind) {
  const [b] = await q.query(`select * from content_banks where kind=$1`, [kind]);
  if (!b) throw notFound('Банк не найден');
  return b as { id: string; kind: BankKind; title: string };
}

// ───────────── Validation shared by import and manual editing ─────────────
export function validateQuestionRow(d: Record<string, string>): string[] {
  const e: string[] = [];
  if (!EXAMS.includes(d.exam?.toUpperCase() as never)) e.push('exam: допустимо SAT, IELTS, AP, NUET');
  if (!d.section) e.push('section: обязательное поле');
  else if (d.section.length > 80) e.push('section: до 80 символов');
  if(d.difficulty&&!['easy','medium','hard'].includes(d.difficulty))e.push('difficulty: easy, medium или hard');
  if ((d.topic ?? '').length > 80) e.push('topic: до 80 символов');
  if (!d.question) e.push('question: обязательное поле');
  else if (d.question.length > 4000) e.push('question: до 4000 символов');
  const opts = ['option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f'].map((k) => d[k] ?? '');
  const lastFilled = opts.reduce((acc, o, i) => (o ? i : acc), -1);
  const filled = opts.slice(0, lastFilled + 1);
  if (filled.length < 2) e.push('Нужно минимум два варианта ответа (option_a, option_b)');
  if (filled.some((o) => !o)) e.push('Варианты должны идти подряд без пропусков');
  if (filled.some((o) => o.length > 500)) e.push('Вариант ответа: до 500 символов');
  if (new Set(filled.map((o) => o.toLowerCase())).size !== filled.length) e.push('Варианты ответа повторяются');
  const correct = (d.correct ?? '').trim().toUpperCase();
  const idx = 'ABCDEF'.indexOf(correct);
  if (correct.length !== 1 || idx < 0) e.push('correct: укажите букву A–F');
  else if (idx >= filled.length) e.push('correct: буква указывает на пустой вариант');
  if ((d.explanation ?? '').length > 4000) e.push('explanation: до 4000 символов');
  return e;
}

export function validateVocabRow(d: Record<string, string>): string[] {
  const e: string[] = [];
  if (!d.word) e.push('word: обязательное поле');
  else if (d.word.length > 80) e.push('word: до 80 символов');
  if (!d.definition) e.push('definition: обязательное поле');
  else if (d.definition.length > 1000) e.push('definition: до 1000 символов');
  if ((d.pronunciation ?? '').length > 120) e.push('pronunciation: до 120 символов');
  if ((d.translation ?? '').length > 1000) e.push('translation: до 1000 символов');
  if ((d.example ?? '').length > 1000) e.push('example: до 1000 символов');
  if (d.publish_date && !/^\d{4}-\d{2}-\d{2}$/.test(d.publish_date)) e.push('publish_date: формат ГГГГ-ММ-ДД');
  return e;
}

const rowKey = (kind: BankKind, d: Record<string, string>) =>
  kind === 'vocabulary' ? d.word?.trim().toLowerCase() : `${d.exam?.toUpperCase()}|${d.question?.trim().toLowerCase()}`;

async function existingKeys(q: Queryable, kind: BankKind, bankId: string): Promise<Set<string>> {
  if (kind === 'vocabulary') {
    const r = await q.query<{ k: string }>(`select lower(word) as k from vocabulary_entries where bank_id=$1 and deleted_at is null`, [bankId]);
    return new Set(r.map((x) => x.k));
  }
  const r = await q.query<{ k: string }>(
    `select qu.exam || '|' || lower(qv.stem) as k from questions qu join question_versions qv on qv.question_id=qu.id and qv.version=qu.current_version
      where qu.bank_id=$1 and qu.deleted_at is null`, [bankId]);
  return new Set(r.map((x) => x.k));
}

/** Validates every row, including duplicates inside the file and against the bank. */
export async function revalidate(q: Queryable, kind: BankKind, bankId: string, rows: ImportRow[]): Promise<ImportRow[]> {
  const existing = await existingKeys(q, kind, bankId);
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const errors = [
      ...(r.formulaCols ?? []).map((c) => `${c}: формулы не допускаются, вставьте значение`),
      ...(kind === 'vocabulary' ? validateVocabRow(r.data) : validateQuestionRow(r.data)),
    ];
    const key = rowKey(kind, r.data);
    if (key && !r.excluded) {
      if (existing.has(key)) errors.push('Дубликат: такая запись уже есть в банке');
      else if (seen.has(key)) errors.push(`Дубликат строки ${seen.get(key)}`);
      else seen.set(key, r.row);
    }
    return { ...r, errors };
  });
}

// ───────────── Excel ─────────────
export async function parseWorkbook(buf: ArrayBuffer, kind: BankKind): Promise<ImportRow[]> {
  if (buf.byteLength > MAX_IMPORT_BYTES) throw invalid('Файл больше 2 МБ');
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf);
  } catch {
    throw invalid('Не удалось прочитать файл. Нужен формат .xlsx (шаблон QAUYM).');
  }
  const ws = wb.worksheets[0];
  if (!ws) throw invalid('В файле нет листов');
  const header = (ws.getRow(1).values as unknown[]).slice(1).map((v) => String(v ?? '').trim().toLowerCase());
  const cols = columnsFor(kind);
  const missing = cols.filter((c) => !header.includes(c) && !['topic','difficulty', 'option_c', 'option_d', 'option_e', 'option_f', 'explanation', 'pronunciation', 'part_of_speech', 'example', 'publish_date', 'translation'].includes(c));
  if (missing.length) throw invalid(`Нет обязательных колонок: ${missing.join(', ')}. Скачайте шаблон.`);
  if (ws.actualRowCount - 1 > MAX_IMPORT_ROWS) throw invalid(`Максимум ${MAX_IMPORT_ROWS} строк за одну загрузку`);
  const rows: ImportRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const data: Record<string, string> = {};
    const formulaCols: string[] = [];
    header.forEach((h, i) => {
      if (!cols.includes(h)) return;
      const cell = row.getCell(i + 1);
      // Formulas are never evaluated or trusted: the row must contain plain values.
      if (cell.type === ExcelJS.ValueType.Formula) formulaCols.push(h);
      let v: unknown = cell.type === ExcelJS.ValueType.Formula ? '' : cell.value;
      if (v instanceof Date) v = v.toISOString().slice(0, 10);
      if (v && typeof v === 'object' && 'richText' in (v as object)) v = (v as { richText: { text: string }[] }).richText.map((t) => t.text).join('');
      if (v && typeof v === 'object' && 'text' in (v as object)) v = (v as { text: string }).text;
      data[h] = String(v ?? '').trim();
    });
    if (Object.values(data).every((x) => !x)) return;
    if (kind !== 'vocabulary') {
      data.exam = (data.exam ?? '').toUpperCase();
      data.correct = (data.correct ?? '').toUpperCase();
    }
    rows.push({ row: n, data, errors: [], excluded: false, formulaCols });
  });
  if (!rows.length) throw invalid('В файле нет строк с данными');
  return rows;
}

export async function templateWorkbook(kind: BankKind): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Данные');
  ws.addRow([...columnsFor(kind)]);
  ws.getRow(1).font = { bold: true };
  if (kind === 'vocabulary') {
    ws.addRow(['resilient', '/rɪˈzɪliənt/', 'adjective', 'Able to recover quickly from difficulties.', 'A resilient learner keeps going after a hard test.', '', 'стойкий']);
  } else {
    ws.addRow(['SAT', 'Math', 'Linear equations', 'If 3x + 5 = 20, what is x?', '3', '5', '15', '25', '', '', 'B', '3x = 15, so x = 5.', 'easy']);
  }
  const help = wb.addWorksheet('Инструкция');
  help.addRow(['Заполняйте строки начиная со второй на листе «Данные». Пример во второй строке можно заменить.']);
  help.addRow(kind === 'vocabulary'
    ? ['word и definition обязательны. publish_date (ГГГГ-ММ-ДД) — дата публикации слова дня, можно оставить пустой.']
    : ['exam: SAT / IELTS / AP / NUET. Минимум два варианта. correct — буква правильного варианта A–F. Формулы не допускаются.']);
  ws.columns.forEach((c) => (c.width = 22));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function exportBank(q: Queryable, a: Actor, kind: BankKind): Promise<Buffer> {
  assertCan(a, 'ops.banks.manage');
  const bank = await bankByKind(q, kind);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Банк');
  if (kind === 'vocabulary') {
    ws.addRow([...V_COLUMNS]);
    const rows = await q.query(`select * from vocabulary_entries where bank_id=$1 and deleted_at is null order by created_at`, [bank.id]);
    for (const r of rows) ws.addRow([r.word, r.pronunciation, r.part_of_speech, r.definition, r.example, r.publish_date, r.translation].map(safeCell));
  } else {
    ws.addRow([...Q_COLUMNS, 'scheduled_dates']);
    const rows = await q.query(
      `select qu.exam, qu.section, qu.topic,qu.difficulty, qv.stem, qv.choices, qv.correct_index, qv.explanation,
              (select string_agg(s.publish_date::text, ', ' order by s.publish_date) from daily_question_schedule s where s.question_id = qu.id) as dates
         from questions qu join question_versions qv on qv.question_id=qu.id and qv.version=qu.current_version
        where qu.bank_id=$1 and qu.deleted_at is null order by qu.exam, qu.section, qu.created_at`, [bank.id]);
    for (const r of rows) {
      const ch: string[] = r.choices;
      ws.addRow([r.exam, r.section, r.topic, r.stem, ...Array.from({ length: 6 }, (_, i) => ch[i] ?? ''), 'ABCDEF'[r.correct_index], r.explanation,r.difficulty,r.dates].map(safeCell));
    }
  }
  ws.getRow(1).font = { bold: true };
  await audit(q, a.id, 'bank.export', { type: 'bank', id: kind });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ───────────── Import batches ─────────────
export async function createImportPreview(q: Queryable, a: Actor, kind: BankKind, filename: string, buf: ArrayBuffer) {
  assertCan(a, 'ops.banks.manage');
  const bank = await bankByKind(q, kind);
  const parsed = await parseWorkbook(buf, kind);
  const rows = await revalidate(q, kind, bank.id, parsed);
  const [b] = await q.query(
    `insert into import_batches (bank_id, filename, uploaded_by, total_rows, rows) values ($1,$2,$3,$4,$5::jsonb) returning id`,
    [bank.id, filename.slice(0, 200), a.id, rows.length, JSON.stringify(rows)]);
  await audit(q, a.id, 'bank.import.upload', { type: 'import_batch', id: b.id }, { kind, rows: rows.length });
  return b.id as string;
}

export async function getBatch(q: Queryable, a: Actor, batchId: string) {
  assertCan(a, 'ops.banks.manage');
  const [b] = await q.query(
    `select ib.*, cb.kind, p.display_name as uploader from import_batches ib join content_banks cb on cb.id=ib.bank_id
       left join profiles p on p.id=ib.uploaded_by where ib.id=$1`, [batchId]);
  if (!b) throw notFound('Загрузка не найдена');
  return b as { id: string; kind: BankKind; bank_id: string; status: string; rows: ImportRow[]; filename: string; [k: string]: unknown };
}

export async function updateBatchRow(q: Queryable, a: Actor, batchId: string, rowNumber: number, patch: { excluded?: boolean; data?: Record<string, string> }) {
  const b = await getBatch(q, a, batchId);
  if (b.status !== 'preview') throw invalid('Загрузка уже подтверждена');
  const cols = columnsFor(b.kind);
  const rows = b.rows.map((r) => {
    if (r.row !== rowNumber) return r;
    const data = { ...r.data };
    let formulaCols = r.formulaCols ?? [];
    if (patch.data) {
      for (const c of cols) if (c in patch.data) data[c] = String(patch.data[c] ?? '').trim().slice(0, 4000);
      formulaCols = formulaCols.filter((c) => !(c in patch.data!));
    }
    if (b.kind !== 'vocabulary') { data.exam = (data.exam ?? '').toUpperCase(); data.correct = (data.correct ?? '').toUpperCase(); }
    return { ...r, data, formulaCols, excluded: patch.excluded ?? r.excluded };
  });
  const validated = await revalidate(q, b.kind, b.bank_id, rows);
  await q.query(`update import_batches set rows=$2::jsonb where id=$1`, [batchId, JSON.stringify(validated)]);
}

async function insertQuestion(q: Queryable, bankId: string, d: Record<string, string>, actorId: string, batchId: string | null) {
  const choices = ['option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f'].map((k) => d[k] ?? '').filter(Boolean);
  const [qu] = await q.query(
    `insert into questions (bank_id, exam, section, topic, import_batch_id, created_by,difficulty) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [bankId, d.exam.toUpperCase(), d.section, d.topic ?? '', batchId, actorId,d.difficulty||null]);
  await q.query(
    `insert into question_versions (question_id, version, stem, choices, correct_index, explanation, created_by) values ($1,1,$2,$3::jsonb,$4,$5,$6)`,
    [qu.id, d.question, JSON.stringify(choices), 'ABCDEF'.indexOf(d.correct.toUpperCase()), d.explanation || null, actorId]);
  return qu.id as string;
}

export async function commitBatch(q: Queryable, a: Actor, batchId: string) {
  const b = await getBatch(q, a, batchId);
  if (b.status !== 'preview') throw invalid('Загрузка уже обработана');
  const rows = await revalidate(q, b.kind, b.bank_id, b.rows);
  const ready = rows.filter((r) => !r.excluded && r.errors.length === 0);
  const blocking = rows.filter((r) => !r.excluded && r.errors.length > 0);
  if (blocking.length) throw invalid(`Исправьте или исключите строки с ошибками: ${blocking.slice(0, 5).map((r) => r.row).join(', ')}${blocking.length > 5 ? '…' : ''}`);
  if (!ready.length) throw invalid('Нет строк для импорта');
  for (const r of ready) {
    if (b.kind === 'vocabulary') {
      if (r.data.publish_date) {
        const [taken] = await q.query(`select 1 from vocabulary_entries where publish_date=$1 and deleted_at is null`, [r.data.publish_date]);
        if (taken) throw conflict(`Строка ${r.row}: на ${r.data.publish_date} уже запланировано слово`);
      }
      await q.query(
        `insert into vocabulary_entries (bank_id, word, pronunciation, part_of_speech, definition, example, publish_date, import_batch_id, translation)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [b.bank_id, r.data.word, r.data.pronunciation || null, r.data.part_of_speech || null, r.data.definition, r.data.example || null, r.data.publish_date || null, batchId, r.data.translation || null]);
    } else {
      await insertQuestion(q, b.bank_id, r.data, a.id, batchId);
    }
  }
  await q.query(`update import_batches set status='committed', committed_at=now(), imported_rows=$2, rows=$3::jsonb where id=$1`, [batchId, ready.length, JSON.stringify(rows)]);
  await audit(q, a.id, 'bank.import.commit', { type: 'import_batch', id: batchId }, { kind: b.kind, imported: ready.length });
  return ready.length;
}

export async function discardBatch(q: Queryable, a: Actor, batchId: string) {
  const b = await getBatch(q, a, batchId);
  if (b.status === 'preview') {
    await q.query(`update import_batches set status='discarded' where id=$1`, [batchId]);
  } else if (b.status === 'committed') {
    // Removes the entries of this upload from active use. Past answers keep their snapshots.
    const today = kzDayKey();
    if (b.kind === 'vocabulary') {
      await q.query(`update vocabulary_entries set deleted_at=now() where import_batch_id=$1 and deleted_at is null`, [batchId]);
    } else {
      await q.query(`delete from daily_question_schedule s using questions qu where s.question_id=qu.id and qu.import_batch_id=$1 and s.publish_date > $2
                       and not exists (select 1 from attempts at where at.schedule_id = s.id)`, [batchId, today]);
      await q.query(`update questions set deleted_at=now() where import_batch_id=$1 and deleted_at is null`, [batchId]);
    }
    await q.query(`update import_batches set status='deleted', deleted_at=now() where id=$1`, [batchId]);
  }
  await audit(q, a.id, 'bank.import.delete', { type: 'import_batch', id: batchId });
}

export async function listBatches(q: Queryable, a: Actor, kind: BankKind) {
  assertCan(a, 'ops.banks.manage');
  return q.query(
    `select ib.id, ib.filename, ib.status, ib.total_rows, ib.imported_rows, ib.uploaded_at, p.display_name as uploader
       from import_batches ib join content_banks cb on cb.id=ib.bank_id left join profiles p on p.id=ib.uploaded_by
      where cb.kind=$1 order by ib.uploaded_at desc limit 30`, [kind]);
}

// ───────────── Entries ─────────────
export async function listEntries(q: Queryable, a: Actor, kind: BankKind, f: { exam?: string; search?: string; page?: number }) {
  assertCan(a, 'ops.banks.manage');
  const bank = await bankByKind(q, kind);
  const term = (f.search ?? '').trim().slice(0, 80).replace(/[%_\\]/g, '');
  const offset = Math.max(0, (f.page ?? 0) * 50);
  if (kind === 'vocabulary') {
    return q.query(
      `select * from vocabulary_entries where bank_id=$1 and deleted_at is null and ($2 = '' or word ilike '%'||$2||'%')
        order by publish_date nulls last, created_at desc limit 50 offset $3`, [bank.id, term, offset]);
  }
  return q.query(
    `select qu.id, qu.exam, qu.section, qu.topic,qu.difficulty, qu.current_version, qu.is_demo, qv.stem, qv.choices, qv.correct_index, qv.explanation,
            (select count(*)::int from attempts at join question_versions v2 on v2.id = at.question_version_id where v2.question_id = qu.id) as attempts
       from questions qu join question_versions qv on qv.question_id=qu.id and qv.version=qu.current_version
      where qu.bank_id=$1 and qu.deleted_at is null and ($2::text is null or qu.exam=$2) and ($3 = '' or qv.stem ilike '%'||$3||'%')
      order by qu.created_at desc limit 50 offset $4`, [bank.id, f.exam || null, term, offset]);
}

export async function bankCounts(q: Queryable) {
  return q.query<{ kind: BankKind; title: string; n: number }>(
    `select cb.kind, cb.title,
            case when cb.kind='vocabulary' then (select count(*)::int from vocabulary_entries v where v.bank_id=cb.id and v.deleted_at is null)
                 else (select count(*)::int from questions qu where qu.bank_id=cb.id and qu.deleted_at is null) end as n
       from content_banks cb order by array_position(array['daily','practice','duel','vocabulary'], cb.kind)`);
}

/** Editing creates a NEW version; past attempts keep pointing at the old one. */
export async function editQuestion(q: Queryable, a: Actor, questionId: string, d: Record<string, string>) {
  assertCan(a, 'ops.banks.manage');
  const [qu] = await q.query(`select * from questions where id=$1 and deleted_at is null`, [questionId]);
  if (!qu) throw notFound('Вопрос не найден');
  const errors = validateQuestionRow({ ...d, exam: qu.exam, section: d.section || qu.section });
  if (errors.length) throw invalid(errors[0]);
  const choices = ['option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f'].map((k) => d[k] ?? '').filter(Boolean);
  const next = qu.current_version + 1;
  await q.query(
    `insert into question_versions (question_id, version, stem, choices, correct_index, explanation, created_by) values ($1,$2,$3,$4::jsonb,$5,$6,$7)`,
    [questionId, next, d.question, JSON.stringify(choices), 'ABCDEF'.indexOf(d.correct.toUpperCase()), d.explanation || null, a.id]);
  await q.query(`update questions set current_version=$2, section=$3, topic=$4,difficulty=$5 where id=$1`, [questionId, next, d.section || qu.section, d.topic ?? qu.topic,d.difficulty||null]);
  // future question-of-the-day slots follow the new text
  await q.query(
    `update daily_question_schedule set question_version_id = (select id from question_versions where question_id=$1 and version=$2)
      where question_id=$1 and publish_date > $3`, [questionId, next, kzDayKey()]);
  await audit(q, a.id, 'bank.question.edit', { type: 'question', id: questionId }, { version: next });
}

export async function addQuestion(q: Queryable, a: Actor, kind: BankKind, d: Record<string, string>) {
  assertCan(a, 'ops.banks.manage');
  if (kind === 'vocabulary') throw invalid('Неверный банк');
  const bank = await bankByKind(q, kind);
  const [r] = await revalidate(q, kind, bank.id, [{ row: 1, data: { ...d, exam: (d.exam ?? '').toUpperCase(), correct: (d.correct ?? '').toUpperCase() }, errors: [], excluded: false }]);
  if (r.errors.length) throw invalid(r.errors[0]);
  const id = await insertQuestion(q, bank.id, r.data, a.id, null);
  await audit(q, a.id, 'bank.question.add', { type: 'question', id }, { kind });
  return id;
}

export async function addVocab(q: Queryable, a: Actor, d: Record<string, string>) {
  assertCan(a, 'ops.banks.manage');
  const bank = await bankByKind(q, 'vocabulary');
  const [r] = await revalidate(q, 'vocabulary', bank.id, [{ row: 1, data: d, errors: [], excluded: false }]);
  if (r.errors.length) throw invalid(r.errors[0]);
  if (d.publish_date) {
    const [taken] = await q.query(`select 1 from vocabulary_entries where publish_date=$1 and deleted_at is null`, [d.publish_date]);
    if (taken) throw conflict('На эту дату уже запланировано слово');
  }
  await q.query(
    `insert into vocabulary_entries (bank_id, word, pronunciation, part_of_speech, definition, example, publish_date, translation) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [bank.id, d.word, d.pronunciation || null, d.part_of_speech || null, d.definition, d.example || null, d.publish_date || null, d.translation || null]);
}

export async function deleteEntry(q: Queryable, a: Actor, kind: BankKind, id: string) {
  assertCan(a, 'ops.banks.manage');
  if (kind === 'vocabulary') {
    await q.query(`update vocabulary_entries set deleted_at=now(), publish_date = case when publish_date > $2 then null else publish_date end where id=$1`, [id, kzDayKey()]);
  } else {
    await q.query(`delete from daily_question_schedule s where s.question_id=$1 and s.publish_date > $2 and not exists (select 1 from attempts at where at.schedule_id=s.id)`, [id, kzDayKey()]);
    await q.query(`update questions set deleted_at=now() where id=$1`, [id]);
  }
  await audit(q, a.id, 'bank.entry.delete', { type: kind, id });
}

/** Clears a bank for future use. Attempts, duels and ratings keep their question snapshots. */
export async function clearBank(q: Queryable, a: Actor, kind: BankKind, confirm: string) {
  assertCan(a, 'ops.banks.manage');
  if (confirm.trim().toUpperCase() !== 'ОЧИСТИТЬ') throw invalid('Для подтверждения введите слово ОЧИСТИТЬ');
  const bank = await bankByKind(q, kind);
  const today = kzDayKey();
  if (kind === 'vocabulary') {
    await q.query(`update vocabulary_entries set deleted_at=now() where bank_id=$1 and deleted_at is null`, [bank.id]);
  } else {
    await q.query(`delete from daily_question_schedule s using questions qu where s.question_id=qu.id and qu.bank_id=$1 and s.publish_date > $2
                     and not exists (select 1 from attempts at where at.schedule_id=s.id)`, [bank.id, today]);
    await q.query(`update questions set deleted_at=now() where bank_id=$1 and deleted_at is null`, [bank.id]);
  }
  await audit(q, a.id, 'bank.clear', { type: 'bank', id: kind });
}

// ───────────── Question of the day schedule ─────────────
export async function dailySchedule(q: Queryable, a: Actor, from = kzDayKey()) {
  assertCan(a, 'ops.banks.manage');
  return q.query(
    `select s.*, qv.stem, (select count(*)::int from attempts at where at.schedule_id=s.id) as answers
       from daily_question_schedule s join question_versions qv on qv.id=s.question_version_id
      where s.publish_date >= ($1::date - 7) order by s.publish_date, s.exam limit 200`, [from]);
}

export async function scheduleDaily(q: Queryable, a: Actor, exam: string, date: string, questionId: string) {
  assertCan(a, 'ops.banks.manage');
  if (!EXAMS.includes(exam as never)) throw invalid('Выберите экзамен');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < kzDayKey()) throw invalid('Дата должна быть сегодня или позже');
  const [qu] = await q.query(
    `select qu.id, qu.exam, qv.id as version_id from questions qu join content_banks b on b.id=qu.bank_id and b.kind='daily'
       join question_versions qv on qv.question_id=qu.id and qv.version=qu.current_version where qu.id=$1 and qu.deleted_at is null`, [questionId]);
  if (!qu) throw notFound('Вопрос не найден в банке вопроса дня');
  if (qu.exam !== exam) throw invalid('Вопрос относится к другому экзамену');
  const [slot] = await q.query(`select s.id, (select count(*)::int from attempts at where at.schedule_id=s.id) as answers from daily_question_schedule s where exam=$1 and publish_date=$2`, [exam, date]);
  if (slot?.answers > 0) throw conflict('На этот вопрос уже отвечали — заменить его нельзя');
  await q.query(
    `insert into daily_question_schedule (exam, publish_date, question_id, question_version_id) values ($1,$2,$3,$4)
     on conflict (exam, publish_date) do update set question_id=excluded.question_id, question_version_id=excluded.question_version_id`,
    [exam, date, questionId, qu.version_id]);
  await audit(q, a.id, 'daily.schedule', { type: 'daily', id: `${exam}:${date}` }, { questionId });
}

/** Manual publication: moves the nearest future slot of this exam to today. */
export async function publishNearestNow(q: Queryable, a: Actor, exam: string) {
  assertCan(a, 'ops.banks.manage');
  const today = kzDayKey();
  const [cur] = await q.query(`select 1 from daily_question_schedule where exam=$1 and publish_date=$2`, [exam, today]);
  if (cur) throw conflict('Вопрос дня на сегодня уже опубликован');
  const [next] = await q.query(`select id from daily_question_schedule where exam=$1 and publish_date > $2 order by publish_date limit 1`, [exam, today]);
  if (!next) throw notFound('Нет запланированных вопросов для этого экзамена');
  await q.query(`update daily_question_schedule set publish_date=$2, published_at=now(), published_by=$3 where id=$1`, [next.id, today, a.id]);
  await audit(q, a.id, 'daily.publish_now', { type: 'daily', id: next.id }, { exam });
}

export async function unscheduleDaily(q: Queryable, a: Actor, slotId: string) {
  assertCan(a, 'ops.banks.manage');
  const r = await q.query(
    `delete from daily_question_schedule s where id=$1 and publish_date > $2 and not exists (select 1 from attempts at where at.schedule_id=s.id) returning id`,
    [slotId, kzDayKey()]);
  if (!r.length) throw invalid('Можно снять только будущий вопрос без ответов');
}
