'use client';

import { useState, useTransition } from 'react';
import { CheckCircle2, XCircle, Loader2, Shuffle, SkipForward, AlertCircle } from 'lucide-react';
import clsx from 'clsx';
import { answerDailyAction, answerPracticeAction, drawPracticeAction, skipPracticeAction } from '@/app/actions/study';

export interface PublicQuestion { versionId: string; stem: string; choices: string[]; exam: string; section: string; topic: string }
export interface Reveal { selectedIndex: number; correctIndex: number; isCorrect: boolean; explanation: string | null }

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** Choices as a radio group; correctness is only shown after the server accepted the answer. */
export function QuestionCard({ question, reveal, onAnswer, pending, name }: {
  question: PublicQuestion; reveal: Reveal | null; onAnswer: (i: number) => void; pending: boolean; name: string;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const locked = Boolean(reveal) || pending;
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-calm">{[question.exam, question.section, question.topic].filter(Boolean).join(' · ')}</p>
      <p className="prose-plain mt-2 text-[1.02rem] font-medium leading-relaxed text-ink">{question.stem}</p>
      <fieldset className="mt-4" disabled={locked}>
        <legend className="sr-only">Варианты ответа</legend>
        <ul className="grid gap-2">
          {question.choices.map((c, i) => {
            const isCorrect = reveal && i === reveal.correctIndex;
            const isWrongPick = reveal && i === reveal.selectedIndex && !reveal.isCorrect;
            return (
              <li key={i}>
                <label className={clsx(
                  'flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 text-sm transition-colors duration-150',
                  !reveal && picked === i && 'border-forest bg-mist-soft',
                  !reveal && picked !== i && 'border-line-strong bg-surface hover:border-forest/50',
                  isCorrect && 'border-success bg-success-soft',
                  isWrongPick && 'border-danger bg-danger-soft',
                  reveal && !isCorrect && !isWrongPick && 'border-line opacity-70',
                  locked && 'cursor-default',
                )}>
                  <input type="radio" name={name} value={i} checked={reveal ? reveal.selectedIndex === i : picked === i}
                    onChange={() => setPicked(i)} className="sr-only peer" />
                  <span className={clsx('grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold peer-focus-visible:ring-2 peer-focus-visible:ring-forest',
                    picked === i && !reveal ? 'border-forest bg-forest text-white' : 'border-line-strong text-subtle')}>{LETTERS[i]}</span>
                  <span className="flex-1 pt-0.5">{c}</span>
                  {isCorrect ? <CheckCircle2 className="size-5 shrink-0 text-success" aria-label="Верный ответ" /> : null}
                  {isWrongPick ? <XCircle className="size-5 shrink-0 text-danger" aria-label="Ваш ответ неверный" /> : null}
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      {!reveal ? (
        <button type="button" className="btn btn-primary mt-4" disabled={picked === null || pending} onClick={() => picked !== null && onAnswer(picked)}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Ответить
        </button>
      ) : (
        <div role="status" className={clsx('mt-4 rounded-2xl p-4 text-sm animate-fade-in', reveal.isCorrect ? 'bg-success-soft' : 'bg-mist-soft')}>
          <p className="font-semibold">{reveal.isCorrect ? 'Верно!' : `Неверно. Правильный ответ: ${LETTERS[reveal.correctIndex]}.`}</p>
          {reveal.explanation ? <p className="prose-plain mt-1 text-muted">{reveal.explanation}</p> : null}
        </div>
      )}
    </div>
  );
}

export function DailyQuestion({ scheduleId, question, initialReveal }: { scheduleId: string; question: PublicQuestion; initialReveal: Reveal | null }) {
  const [reveal, setReveal] = useState<Reveal | null>(initialReveal);
  const [error, setError] = useState<string | null>(null);
  const [first, setFirst] = useState<boolean | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <QuestionCard name={`daily-${scheduleId}`} question={question} reveal={reveal} pending={pending} onAnswer={(i) => start(async () => {
        setError(null);
        const r = await answerDailyAction(scheduleId, i);
        if (r?.ok && r.data?.reveal) {
          const rv = r.data.reveal as Reveal & { first: boolean };
          setReveal(rv);
          setFirst(rv.first);
        } else setError(r?.error ?? 'Не удалось отправить ответ');
      })} />
      {first === false ? <p className="mt-2 text-xs text-subtle">Засчитан ваш первый ответ — повторные не меняют результат.</p> : null}
      {error ? <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-danger"><AlertCircle className="size-4" aria-hidden />{error}</p> : null}
    </>
  );
}

type Draw = { drawId: string; question: PublicQuestion };

export function RandomPractice({ initialDraw, remaining: initialRemaining, limit, exams, filters, defaultExam }: {
  initialDraw: Draw | null; remaining: number; limit: number; exams: string[];
  filters: { exam: string; section: string; topic: string; difficulty:string|null; n: number }[]; defaultExam: string;
}) {
  const [draw, setDraw] = useState<Draw | null>(initialDraw);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [remaining, setRemaining] = useState(initialRemaining);
  const [exam, setExam] = useState(initialDraw?.question.exam ?? defaultExam);
  const [section, setSection] = useState('');
  const [topic,setTopic]=useState('');
  const [difficulty,setDifficulty]=useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sections = [...new Set(filters.filter((f) => !exam||f.exam === exam).map((f) => f.section).filter(Boolean))];
  const topics=[...new Set(filters.filter(f=>(!exam||f.exam===exam)&&(!section||f.section===section)).map(f=>f.topic).filter(Boolean))];

  const next = () => start(async () => {
    setError(null);
    const r = await drawPracticeAction({ exam, section: section || undefined,topic:topic||undefined,difficulty:difficulty||undefined });
    if (r?.ok && r.data?.draw) { setDraw(r.data.draw as Draw); setReveal(null); }
    else setError(r?.error ?? 'Не удалось получить вопрос');
  });
  const skip = () => start(async () => {
    if (!draw) return;
    await skipPracticeAction(draw.drawId);
    const r = await drawPracticeAction({ exam, section: section || undefined,topic:topic||undefined,difficulty:difficulty||undefined });
    if (r?.ok && r.data?.draw) { setDraw(r.data.draw as Draw); setReveal(null); }
    else { setDraw(null); setError(r?.error ?? null); }
  });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ink" aria-live="polite">
          Осталось ответов сегодня: <span className="tabular font-display text-lg font-extrabold text-forest">{remaining}</span> из {limit}
        </p>
        <div className="flex gap-1" aria-hidden>{Array.from({ length: limit }, (_, i) => <span key={i} className={clsx('h-1.5 w-6 rounded-full', i < limit - remaining ? 'bg-forest' : 'bg-mist')} />)}</div>
      </div>
      {!draw || reveal ? (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="field">
            <label className="label" htmlFor="pr-exam">Экзамен</label>
            <select id="pr-exam" className="input" value={exam} onChange={(e) => { setExam(e.target.value); setSection('');setTopic(''); }}>
              <option value="">Любой экзамен</option>
              {exams.map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="pr-section">Раздел</label>
            <select id="pr-section" className="input" value={section} onChange={(e) => {setSection(e.target.value);setTopic('')}}>
              <option value="">Любой</option>
              {sections.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <label className="field">Тема<select className="input" value={topic} onChange={e=>setTopic(e.target.value)}><option value="">Любая</option>{topics.map(t=><option key={t}>{t}</option>)}</select></label>
          <label className="field">Сложность<select className="input" value={difficulty} onChange={e=>setDifficulty(e.target.value)}><option value="">Любая</option><option value="easy">Лёгкая</option><option value="medium">Средняя</option><option value="hard">Сложная</option></select></label>
          <button type="button" className="btn btn-primary" onClick={next} disabled={pending || remaining === 0}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Shuffle className="size-4" aria-hidden />} {reveal ? 'Следующий вопрос' : 'Получить вопрос'}
          </button>
        </div>
      ) : null}
      {draw ? (
        <div className="mt-5 border-t border-line pt-5">
          <QuestionCard key={draw.drawId} name={`draw-${draw.drawId}`} question={draw.question} reveal={reveal} pending={pending} onAnswer={(i) => start(async () => {
            setError(null);
            const r = await answerPracticeAction(draw.drawId, i);
            if (r?.ok && r.data?.reveal) {
              const rv = r.data.reveal as Reveal & { remaining: number };
              setReveal(rv); setRemaining(rv.remaining);
            } else setError(r?.error ?? 'Не удалось отправить ответ');
          })} />
          {!reveal ? (
            <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={skip} disabled={pending}>
              <SkipForward className="size-4" aria-hidden /> Пропустить (не тратит лимит)
            </button>
          ) : null}
        </div>
      ) : null}
      {remaining === 0 && (!draw || reveal) ? <p className="mt-4 rounded-2xl bg-mist-soft p-4 text-sm">Лимит на сегодня исчерпан. Новые 5 ответов — после полуночи по времени Астаны.</p> : null}
      {error ? <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-danger"><AlertCircle className="size-4" aria-hidden />{error}</p> : null}
    </div>
  );
}
