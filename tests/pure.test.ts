import { describe, expect, it } from 'vitest';
import { addDays, kzDayKey, kzDayStart, kzWeekStart, parseKzLocal } from '@/lib/time';
import { decideOutcome } from '@/server/domain/duels';
import { submissionStatus } from '@/server/domain/assignments';
import { cycleWindow } from '@/server/domain/reports';
import { computeStreak } from '@/server/domain/progress';
import { safeCell, validateQuestionRow } from '@/server/domain/banks';
import { classifyVideoUrl } from '@/server/domain/lessons';
import { safeHttpUrl, MEETING_HOSTS } from '@/server/validation';

describe('Kazakhstan time (UTC+5)', () => {
  it('day boundary is 00:00 Astana, not UTC', () => {
    expect(kzDayKey(new Date('2026-12-06T18:59:59Z'))).toBe('2026-12-06');
    expect(kzDayKey(new Date('2026-12-06T19:00:00Z'))).toBe('2026-12-07');
    expect(kzDayStart('2026-12-07').toISOString()).toBe('2026-12-06T19:00:00.000Z');
  });
  it('weeks start on Monday', () => {
    expect(kzWeekStart('2026-12-07')).toBe('2026-12-07'); // Monday
    expect(kzWeekStart('2026-12-13')).toBe('2026-12-07'); // Sunday
    expect(kzWeekStart('2026-12-14')).toBe('2026-12-14');
  });
  it('parses datetime-local as Astana time', () => {
    expect(parseKzLocal('2026-12-07T19:00')?.toISOString()).toBe('2026-12-07T14:00:00.000Z');
    expect(parseKzLocal('garbage')).toBeNull();
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('duel outcome', () => {
  it('more correct answers wins', () => {
    expect(decideOutcome({ correct: 3, timeMs: 90000 }, { correct: 2, timeMs: 1000 })).toBe('player1');
  });
  it('equal correct → lower total time of correct answers wins', () => {
    expect(decideOutcome({ correct: 2, timeMs: 20000 }, { correct: 2, timeMs: 15000 })).toBe('player2');
  });
  it('equal correct and time → draw; zero correct is a draw', () => {
    expect(decideOutcome({ correct: 2, timeMs: 15000 }, { correct: 2, timeMs: 15000 })).toBe('draw');
    expect(decideOutcome({ correct: 0, timeMs: 0 }, { correct: 0, timeMs: 0 })).toBe('draw');
  });
});

describe('submission status', () => {
  const due = new Date('2026-12-10T18:59:00Z');
  it('covers all states', () => {
    expect(submissionStatus({ dueAt: due, closed: false, submission: null, now: new Date('2026-12-09T00:00:00Z') })).toBe('pending');
    expect(submissionStatus({ dueAt: due, closed: false, submission: null, now: new Date('2026-12-11T00:00:00Z') })).toBe('overdue');
    expect(submissionStatus({ dueAt: due, closed: true, submission: null })).toBe('closed_missing');
    expect(submissionStatus({ dueAt: due, closed: true, submission: { isLate: true } })).toBe('late');
    expect(submissionStatus({ dueAt: due, closed: false, submission: { isLate: false } })).toBe('on_time');
  });
});

describe('weekly report window', () => {
  it('opens at 00:00 Astana and lasts exactly 7 days', () => {
    const w = cycleWindow('2026-12-07');
    expect(w.opensAt.toISOString()).toBe('2026-12-06T19:00:00.000Z');
    expect(w.dueAt.toISOString()).toBe('2026-12-13T19:00:00.000Z');
  });
});

describe('streak', () => {
  it('counts consecutive days ending today or yesterday', () => {
    expect(computeStreak(new Set(['2026-12-05', '2026-12-06', '2026-12-07']), '2026-12-07')).toBe(3);
    expect(computeStreak(new Set(['2026-12-05', '2026-12-06']), '2026-12-07')).toBe(2);
    expect(computeStreak(new Set(['2026-12-04']), '2026-12-07')).toBe(0);
  });
});

describe('excel safety and validation', () => {
  it('neutralises formula injection', () => {
    expect(safeCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(safeCell('+1')).toBe(`'+1`);
    expect(safeCell('@cmd')).toBe(`'@cmd`);
    expect(safeCell('normal')).toBe('normal');
    expect(safeCell(5)).toBe(5);
  });
  it('validates question rows', () => {
    const ok = { exam: 'SAT', section: 'Math', topic: '', question: 'Q?', option_a: '1', option_b: '2', correct: 'B', explanation: '' };
    expect(validateQuestionRow(ok)).toEqual([]);
    expect(validateQuestionRow({ ...ok, correct: 'C' })).toContain('correct: буква указывает на пустой вариант');
    expect(validateQuestionRow({ ...ok, exam: 'GRE' }).length).toBe(1);
    expect(validateQuestionRow({ ...ok, option_b: '1' })).toContain('Варианты ответа повторяются');
  });
});

describe('url safety', () => {
  it('only https, no credentials, optional host allow-list', () => {
    expect(() => safeHttpUrl('javascript:alert(1)')).toThrow();
    expect(() => safeHttpUrl('http://meet.google.com/abc')).toThrow();
    expect(() => safeHttpUrl('https://user:pw@meet.google.com/abc')).toThrow();
    expect(safeHttpUrl('https://meet.google.com/abc-defg-hij', { hosts: MEETING_HOSTS })).toBe('https://meet.google.com/abc-defg-hij');
    expect(() => safeHttpUrl('https://evil.example/meet', { hosts: MEETING_HOSTS })).toThrow();
  });
  it('embeds only whitelisted video providers', () => {
    expect(classifyVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ').embedUrl).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(classifyVideoUrl('https://vimeo.com/123456').provider).toBe('vimeo');
    expect(classifyVideoUrl('https://example.com/video').embedUrl).toBeNull();
  });
});
