'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { Loader2, Timer, Trophy, Swords } from 'lucide-react';
import clsx from 'clsx';
import { answerDuelAction, duelStateAction } from '@/app/actions/study';

type Ans = { idx: number; isCorrect: boolean; timedOut: boolean; elapsedMs: number | null; correctIndex: number; selectedIndex: number | null };
type State = {
  match: { id: string; exam: string; section: string; status: 'active' | 'finished'; me: 'player1' | 'player2'; p1Name: string; p2Name: string;
    result: string | null; p1Correct: number | null; p2Correct: number | null; p1TimeMs: number | null; p2TimeMs: number | null };
  myAnswers: Ans[];
  current: { idx: number; stem: string; choices: string[]; secondsLeft: number } | null;
  waiting?: boolean;
};
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const secs = (ms: number | null) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} с`);

export function DuelMatch({ initial, total }: { initial: State; total: number }) {
  const [state, setState] = useState<State>(initial);
  const [left, setLeft] = useState(initial.current?.secondsLeft ?? 0);
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Reset the local countdown whenever the server sends a new question state (render-time adjustment, no effect).
  const [seen, setSeen] = useState(initial.current);
  if (seen !== state.current) {
    if (state.current?.idx !== seen?.idx) setPicked(null);
    setSeen(state.current);
    setLeft(state.current?.secondsLeft ?? 0);
  }
  const cur = state.current;
  const matchId = state.match.id;

  const refresh = useCallback(async () => {
    const r = await duelStateAction(matchId);
    if (r?.ok && r.data?.state) setState(r.data.state as State);
  }, [matchId]);

  useEffect(() => {
    if (!cur) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [cur]);

  // Time is up locally: send a picked answer (the server decides whether it was in time),
  // otherwise re-read the state after the server-side grace period marks the timeout.
  useEffect(() => {
    if (!cur || left > 0) return;
    const t = setTimeout(() => start(async () => {
      if (picked !== null) {
        const r = await answerDuelAction(matchId, cur.idx, picked);
        if (r?.ok && r.data?.state) { setState(r.data.state as State); return; }
      }
      await refresh();
    }), picked !== null ? 0 : 2600);
    return () => clearTimeout(t);
  }, [left, cur]); // eslint-disable-line react-hooks/exhaustive-deps

  // waiting for the opponent: poll
  const status = state.match.status;
  useEffect(() => {
    if (status !== 'active' || cur) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [status, cur, refresh]);

  const submit = () => start(async () => {
    if (picked === null || !cur) return;
    setError(null);
    const r = await answerDuelAction(matchId, cur.idx, picked);
    if (r?.ok && r.data?.state) setState(r.data.state as State);
    else setError(r?.error ?? 'Ответ не принят');
  });

  const m = state.match;
  const me = m.me === 'player1' ? m.p1Name : m.p2Name;
  const them = m.me === 'player1' ? m.p2Name : m.p1Name;

  if (m.status === 'finished') {
    const myC = m.me === 'player1' ? m.p1Correct : m.p2Correct;
    const thC = m.me === 'player1' ? m.p2Correct : m.p1Correct;
    const myT = m.me === 'player1' ? m.p1TimeMs : m.p2TimeMs;
    const thT = m.me === 'player1' ? m.p2TimeMs : m.p1TimeMs;
    const outcome = m.result === 'draw' ? 'draw' : m.result === m.me ? 'win' : 'loss';
    return (
      <div className="card card-pad text-center animate-fade-up" role="status">
        <Trophy className={clsx('mx-auto size-12', outcome === 'win' ? 'text-forest' : 'text-calm')} aria-hidden />
        <p className="mt-3 font-display text-3xl font-extrabold">{outcome === 'win' ? 'Победа!' : outcome === 'draw' ? 'Ничья' : 'Поражение'}</p>
        <p className="mt-1 text-sm text-muted">Результат сохранён в истории матчей.</p>
        <div className="mx-auto mt-6 grid max-w-md grid-cols-2 gap-3 text-left">
          <ScoreBox name={`${me} (вы)`} correct={myC} time={myT} total={total} highlight={outcome === 'win'} />
          <ScoreBox name={them} correct={thC} time={thT} total={total} highlight={outcome === 'loss'} />
        </div>
        <p className="mx-auto mt-4 max-w-md text-xs text-subtle">Победитель определяется по числу верных ответов, при равенстве — по суммарному времени. Если и время равно — ничья.</p>
        <AnswerReview answers={state.myAnswers} />
        <Link href="/app/duels" className="btn btn-primary mt-6">К дуэлям</Link>
      </div>
    );
  }

  if (!cur) {
    return (
      <div className="card card-pad text-center" role="status">
        <Loader2 className="mx-auto size-8 animate-spin text-forest" aria-hidden />
        <p className="mt-3 font-semibold">Вы ответили на все вопросы</p>
        <p className="mt-1 text-sm text-muted">Ждём, пока {them} закончит. Результат появится автоматически.</p>
        <AnswerReview answers={state.myAnswers} />
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, (left / 30) * 100));
  return (
    <div className="card card-pad">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-subtle">Вопрос {cur.idx + 1} из {total}</p>
        <p className={clsx('tabular flex items-center gap-1.5 font-display text-xl font-extrabold', left <= 5 ? 'text-danger' : 'text-forest')} aria-live={left <= 5 ? 'assertive' : 'off'}>
          <Timer className="size-5" aria-hidden /> {left} с
        </p>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mist" aria-hidden><div className="h-full bg-forest transition-[width] duration-1000 ease-linear" style={{ width: `${pct}%` }} /></div>
      <p className="prose-plain mt-5 text-[1.05rem] font-medium leading-relaxed">{cur.stem}</p>
      <fieldset className="mt-4" disabled={pending}>
        <legend className="sr-only">Варианты ответа</legend>
        <ul className="grid gap-2 sm:grid-cols-2">
          {cur.choices.map((c, i) => (
            <li key={i}>
              <label className={clsx('flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 text-sm transition-colors duration-150',
                picked === i ? 'border-forest bg-mist-soft' : 'border-line-strong bg-surface hover:border-forest/50')}>
                <input type="radio" name={`duel-${cur.idx}`} className="peer sr-only" checked={picked === i} onChange={() => setPicked(i)} />
                <span className={clsx('grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold peer-focus-visible:ring-2 peer-focus-visible:ring-forest', picked === i ? 'border-forest bg-forest text-white' : 'border-line-strong text-subtle')}>{LETTERS[i]}</span>
                <span className="flex-1 pt-0.5">{c}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <button type="button" className="btn btn-primary mt-4" onClick={submit} disabled={picked === null || pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Swords className="size-4" aria-hidden />} Ответить
      </button>
      {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
      <p className="mt-4 text-xs text-subtle">Время считает сервер с момента показа вопроса. Если не ответить за 30 секунд, вопрос засчитывается как неверный.</p>
    </div>
  );
}

function ScoreBox({ name, correct, time, total, highlight }: { name: string; correct: number | null; time: number | null; total: number; highlight: boolean }) {
  return (
    <div className={clsx('rounded-2xl border p-3', highlight ? 'border-forest bg-mist-soft' : 'border-line')}>
      <p className="truncate text-sm font-semibold">{name}</p>
      <p className="tabular mt-1 font-display text-2xl font-extrabold">{correct ?? 0}/{total}</p>
      <p className="tabular text-xs text-subtle">время: {secs(time)}</p>
    </div>
  );
}

function AnswerReview({ answers }: { answers: Ans[] }) {
  if (!answers.length) return null;
  return (
    <ol className="mx-auto mt-5 flex max-w-md justify-center gap-2" aria-label="Ваши ответы">
      {answers.map((a) => (
        <li key={a.idx} className={clsx('rounded-xl px-3 py-1.5 text-xs font-semibold', a.isCorrect ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
          {a.idx + 1}: {a.timedOut ? 'время вышло' : a.isCorrect ? 'верно' : `неверно (ответ ${LETTERS[a.correctIndex]})`}
        </li>
      ))}
    </ol>
  );
}
