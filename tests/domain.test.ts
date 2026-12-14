import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import type { Database, Queryable } from '@/server/db/client';
import { loadActor } from '@/server/authz';
import { toKzLocalInput, kzDayKey } from '@/lib/time';
import { actor, expectCode, newUser, podId, seededDb } from './helpers';
import { answerDaily, answerPractice, dailyQuestion, drawPractice, practiceUsage, skipPractice } from '@/server/domain/practice';
import { answerDuel, finalizeIfDue, invite, matchState, respond } from '@/server/domain/duels';
import { getAssignment, issueAssignment, myAssignments, submitWork } from '@/server/domain/assignments';
import { addMember, createPod, getPod, podsForActor, transferMember } from '@/server/domain/pods';
import { feedbackForOps, getHelpRequest, getTicket, myFeedback } from '@/server/domain/support';
import { currentCycle, submitReport } from '@/server/domain/reports';
import { commitBatch, createImportPreview, getBatch, updateBatchRow } from '@/server/domain/banks';
import { assignmentProgress, computeProgress, periodRange } from '@/server/domain/progress';
import { calendarItems, nextMeeting } from '@/server/domain/events';
import { channelHistory, sendMessage } from '@/server/domain/community';

let db: Database;
beforeAll(async () => {
  db = await seededDb();
});
afterAll(async () => {
  await db?.close();
});

describe('targeted dashboard reads', () => {
  it('gets the same assignment summary with one query instead of the full report', async () => {
    const a = await actor(db, 'Мадина Р.');
    const calls: string[] = [];
    const q: Queryable = { query: (sql, params) => { calls.push(sql); return db.query(sql, params); } };
    const summary = await assignmentProgress(q, a.id, periodRange('7d'));
    expect(calls).toHaveLength(1);
    expect(summary).toEqual((await computeProgress(db, a, '7d')).assignments);
  });

  it('only queries a selected Pod, preserving the actor’s existing visibility', async () => {
    const a = await actor(db, 'Мадина Р.');
    const [p] = await podsForActor(db, a);
    expect(p).toBeDefined();
    const calls: unknown[][] = [];
    const q: Queryable = { query: (sql, params) => { calls.push(params ?? []); return db.query(sql, params); } };
    expect(await getPod(q, a, p.id)).toEqual(p);
    expect(calls).toEqual([[[p.id]]]);
    const outsider = await newUser(db, 'Проверка доступа к Pod');
    await expectCode(getPod(q, outsider, p.id), 'FORBIDDEN');
    expect(calls).toHaveLength(1);
  });

  it('filtered calendar and next meeting match the full visible calendar, using one query each', async () => {
    const a = await actor(db, 'Мадина Р.');
    const from = new Date();
    const to = new Date(from.getTime() + 90 * 86400_000);
    const full = await calendarItems(db, a, { from, to });
    const calls: string[] = [];
    const q: Queryable = { query: (sql, params) => { calls.push(sql); return db.query(sql, params); } };
    const meetings = await calendarItems(q, a, { from, to, kinds: ['pod_meeting'] });
    expect(calls).toHaveLength(1);
    expect(meetings).toEqual(full.filter(m => m.kind === 'pod_meeting'));
    expect((await nextMeeting(q, a, from, to))?.id ?? null).toBe(meetings.find(m => m.status === 'scheduled')?.id ?? null);
    expect(calls).toHaveLength(2);
  });
});

describe('demo seed', () => {
  it('is idempotent and marks everyone as demo', async () => {
    const { ensureDemoSeed } = await import('@/server/db/seed');
    expect(await ensureDemoSeed(db)).toBe(false);
    const [{ n }] = await db.query(`select count(*)::int as n from profiles where not is_demo`);
    expect(n).toBe(0);
  });
});

describe('random practice: 5 answers per Kazakhstan day', () => {
  it('skips do not consume the limit; the 6th answer is refused', async () => {
    const a = await actor(db, 'Алия Н.');
    const d0 = await db.tx((q) => drawPractice(q, a, { exam: 'NUET' }));
    expect(d0.question).not.toHaveProperty('correctIndex');
    await db.tx((q) => skipPractice(q, a, d0.drawId));
    expect((await practiceUsage(db, a.id)).used).toBe(0);
    for (let i = 0; i < 5; i++) {
      const d = await db.tx((q) => drawPractice(q, a, { exam: 'NUET' }));
      const r = await db.tx((q) => answerPractice(q, a, d.drawId, 0));
      expect(r.remaining).toBe(4 - i);
    }
    await expectCode(db.tx((q) => drawPractice(q, a, { exam: 'NUET' })), 'LIMIT');
    expect((await practiceUsage(db, a.id)).used).toBe(5);
  });

  it('a repeated answer for the same draw does not count twice', async () => {
    const a = await newUser(db, 'Тест Повтор', ['NUET']);
    const d = await db.tx((q) => drawPractice(q, a, { exam: 'NUET' }));
    const r1 = await db.tx((q) => answerPractice(q, a, d.drawId, 1));
    const r2 = await db.tx((q) => answerPractice(q, a, d.drawId, 2));
    expect(r2.selectedIndex).toBe(r1.selectedIndex);
    expect((await practiceUsage(db, a.id)).used).toBe(1);
  });
});

describe('question of the day', () => {
  it('only the first answer counts', async () => {
    const a = await newUser(db, 'Тест Дня', ['SAT']);
    const dq = await dailyQuestion(db, a, 'SAT');
    expect(dq.question).toBeTruthy();
    expect(dq.reveal).toBeNull();
    const first = await db.tx((q) => answerDaily(q, a, dq.scheduleId!, 0));
    const second = await db.tx((q) => answerDaily(q, a, dq.scheduleId!, 1));
    expect(first.first).toBe(true);
    expect(second.first).toBe(false);
    expect(second.selectedIndex).toBe(0);
    const [{ n }] = await db.query(`select count(*)::int as n from attempts where user_id=$1 and mode='daily'`, [a.id]);
    expect(n).toBe(1);
  });
});

describe('duels', () => {
  it('runs a full match without giving study points', async () => {
    const p1 = await actor(db, 'Мадина Р.');
    const p2 = await actor(db, 'Данияр Е.');
    const inv = await db.tx((q) => invite(q, p1, p2.id, 'SAT', 'Math'));
    const invId = (inv as { id?: string; invitationId?: string }).id ?? (inv as { invitationId: string }).invitationId;
    const { matchId } = await db.tx((q) => respond(q, p2, invId, true));
    expect(matchId).toBeTruthy();
    for (const p of [p1, p2]) {
      for (let i = 0; i < 3; i++) {
        const st = await db.tx((q) => matchState(q, p, matchId!));
        expect(st.current?.idx).toBe(i);
        expect(st.current).not.toHaveProperty('correctIndex');
        await db.tx((q) => answerDuel(q, p, matchId!, i, 0));
      }
    }
    const [m] = await db.query(`select * from duel_matches where id=$1`, [matchId]);
    expect(m.status).toBe('finished');
    const ledger = await db.query(`select * from rating_ledger where match_id=$1`, [matchId]);
    expect(ledger.length).toBe(0);
    expect(await db.tx((q) => finalizeIfDue(q, matchId!))).toBe(false);
  });
});

describe('assignments', () => {
  it('freezes recipients at issue time; late newcomers do not get old work', async () => {
    const mentor = await actor(db, 'Ерлан К.');
    const ops = await actor(db, 'Камила Т.');
    const sat1 = await podId(db, 'SAT', 1);
    const due = toKzLocalInput(new Date(Date.now() + 3 * 86400_000));
    const issued = await db.tx((q) => issueAssignment(q, mentor, { podId: sat1, title: 'Тест: заморозка', description: 'x', dueLocal: due }));
    const asgId = issued.assignment.id as string;
    expect(issued.recipientCount).toBe(3);
    const [{ n: before }] = await db.query(`select count(*)::int as n from assignment_recipients where assignment_id=$1`, [asgId]);
    expect(before).toBe(3);
    const late = await newUser(db, 'Новичок', ['SAT']);
    await db.tx((q) => addMember(q, ops, sat1, late.id, 'Тест'));
    const lateActor = (await loadActor(db, late.id))!;
    const mine = await myAssignments(db, lateActor);
    expect(mine.find((x) => (x as { id: string }).id === asgId)).toBeUndefined();
    await expectCode(db.tx((q) => submitWork(q, lateActor, { assignmentId: asgId, content: 'hi' })), 'FORBIDDEN');

    const student = await actor(db, 'Айгерим С.');
    await db.tx((q) => submitWork(q, student, { assignmentId: asgId, content: 'Готово' }));
    const view = await getAssignment(db, student, asgId);
    expect(JSON.stringify(view)).toContain('on_time');
  });

  it('transfer keeps history and moves the active membership', async () => {
    const ops = await actor(db, 'Камила Т.');
    const u = await newUser(db, 'Переводимый', ['SAT']);
    const sat1 = await podId(db, 'SAT', 1);
    const ielts2 = await podId(db, 'IELTS', 2);
    await db.tx((q) => addMember(q, ops, sat1, u.id, 'Тест'));
    await db.tx((q) => transferMember(q, ops, sat1, ielts2, u.id, 'Сменил экзамен'));
    const rows = await db.query(`select pod_id, left_at from pod_memberships where user_id=$1 order by joined_at`, [u.id]);
    expect(rows.length).toBe(2);
    expect(rows[0].left_at).not.toBeNull();
    expect(rows[1].pod_id).toBe(ielts2);
    expect(rows[1].left_at).toBeNull();
  });
});

describe('permissions and RLS', () => {
  it('participants cannot manage Pods; mentors cannot read Pod feedback', async () => {
    const student = await actor(db, 'Айгерим С.');
    const mentor = await actor(db, 'Ерлан К.');
    await expectCode(db.tx((q) => createPod(q, student, { exam: 'SAT', number: 99 })), 'FORBIDDEN');
    await expectCode(feedbackForOps(db, mentor, false), 'FORBIDDEN');
  });

  it('RLS hides feedback from mentors and other students’ submissions', async () => {
    const student = await actor(db, 'Айгерим С.');
    const mentor = await actor(db, 'Ерлан К.');
    const ops = await actor(db, 'Камила Т.');
    const daniyar = await actor(db, 'Данияр Е.');
    const asUser = (uid: string, sql: string, p: unknown[] = []) => db.asUser(uid, (q) => q.query(sql, p));
    expect((await asUser(mentor.id, `select * from pod_feedback`)).length).toBe(0);
    expect((await asUser(student.id, `select * from pod_feedback`)).length).toBe(1);
    expect((await asUser(ops.id, `select * from pod_feedback`)).length).toBeGreaterThan(0);
    expect((await asUser(daniyar.id, `select * from submissions where user_id=$1`, [student.id])).length).toBe(0);
    expect((await asUser(mentor.id, `select * from submissions where user_id=$1`, [student.id])).length).toBeGreaterThan(0);
    expect((await asUser(daniyar.id, `select * from support_tickets where user_id=$1`, [student.id])).length).toBe(0);
  });

  it('pod chat is visible only to members, mentors and ops', async () => {
    const outsider = await actor(db, 'Тимур С.');
    const student = await actor(db, 'Айгерим С.');
    const [ch] = await db.query(`select id from chat_channels where pod_id=$1`, [await podId(db, 'SAT', 1)]);
    await expectCode(channelHistory(db, outsider, ch.id), 'FORBIDDEN');
    const clientId = crypto.randomUUID();
    await db.tx((q) => sendMessage(q, student, ch.id, clientId, 'Привет!'));
    await db.tx((q) => sendMessage(q, student, ch.id, clientId, 'Привет!'));
    const [{ n }] = await db.query(`select count(*)::int as n from messages where client_id=$1`, [clientId]);
    expect(n).toBe(1);
  });
});

describe('RLS-scoped reads with joins', () => {
  it('owner/ops reads that join names and Pods work; private profile columns stay closed', async () => {
    const student = await actor(db, 'Айгерим С.');
    const ops = await actor(db, 'Камила Т.');
    const mine = await myFeedback(db, student);
    expect(mine.length).toBe(1);
    expect(mine[0].exam).toBeTruthy();
    expect((await feedbackForOps(db, ops, false)).length).toBeGreaterThan(0);
    const [ch] = await db.query(`select id from chat_channels where pod_id=$1`, [await podId(db, 'SAT', 1)]);
    const history = await channelHistory(db, student, ch.id);
    expect(history.every((m) => typeof m.authorName === 'string')).toBe(true);
    const [h] = await db.query(`select id from help_requests limit 1`);
    if (h) await expect(getHelpRequest(db, ops, h.id)).resolves.toBeTruthy();
    const [t] = await db.query(`select id, user_id from support_tickets limit 1`);
    const owner = await loadActor(db, t.user_id);
    await expect(getTicket(db, owner!, t.id)).resolves.toBeTruthy();
    await expect(db.asUser(student.id, (q) => q.query(`select discord_id from profiles limit 1`))).rejects.toThrow();
  });
});

describe('weekly reports', () => {
  it('a report inside the window is not late; resubmission creates a version', async () => {
    const mentor = await actor(db, 'Ерлан К.');
    const c = await currentCycle(db);
    const sat1 = await podId(db, 'SAT', 1);
    const input = { done: 'Работа', meetings: '', attendanceNotes: '', problems: '', helpNeeded: '' };
    const r1 = await db.tx((q) => submitReport(q, mentor, c.id, sat1, input));
    const r2 = await db.tx((q) => submitReport(q, mentor, c.id, sat1, { ...input, done: 'Обновлено' }));
    expect(r1.is_late).toBe(false);
    expect(r2.version).toBe(2);
  });
});

describe('bank import', () => {
  it('previews, fixes a row, commits; formulas are rejected', async () => {
    const ops = await actor(db, 'Камила Т.');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('questions');
    ws.addRow(['exam', 'section', 'topic', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f', 'correct', 'explanation']);
    ws.addRow(['SAT', 'Math', 'Test', 'Импорт: 2+2?', '3', '4', '', '', '', '', 'B', '']);
    ws.addRow(['SAT', 'Math', 'Test', 'Импорт: 3+3?', '5', '6', '', '', '', '', 'Z', '']);
    const r = ws.addRow(['SAT', 'Math', 'Test', 'Импорт: формула', '1', '2', '', '', '', '', 'A', '']);
    r.getCell(5).value = { formula: '1+1' } as ExcelJS.CellFormulaValue;
    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const batchId = await db.tx((q) => createImportPreview(q, ops, 'practice', 'test.xlsx', buf));
    const b = await getBatch(db, ops, batchId);
    expect(b.rows.map((x) => x.errors.length > 0)).toEqual([false, true, true]);
    expect(b.rows[2].errors.join()).toContain('формулы');
    await expectCode(db.tx((q) => commitBatch(q, ops, batchId)), 'VALIDATION');
    await db.tx((q) => updateBatchRow(q, ops, batchId, 3, { data: { correct: 'B' } }));
    await db.tx((q) => updateBatchRow(q, ops, batchId, 4, { excluded: true }));
    expect(await db.tx((q) => commitBatch(q, ops, batchId))).toBe(2);
  });
});

describe('progress', () => {
  it('computes from real records only', async () => {
    const student = await actor(db, 'Айгерим С.');
    const p = await computeProgress(db, student, '30d');
    expect(p).toBeTruthy();
    expect(JSON.stringify(p)).not.toContain('NaN');
    expect(kzDayKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
