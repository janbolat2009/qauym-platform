import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, BookA, Sparkles, Target, RotateCcw, Layers, Swords, Trophy } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { mistakes, dailyQuestion, openDraw, practiceFilters, practiceUsage, wordOfTheDay } from '@/server/domain/practice';
import { EXAMS, type Exam } from '@/server/authz';
import { DailyQuestion, RandomPractice } from '@/components/practice';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { ActionForm, SubmitButton } from '@/components/forms';
import { saveWordAction } from '@/app/actions/study';

export const metadata: Metadata = { title: 'Практика' };
export const dynamic = 'force-dynamic';

export default async function PracticePage({ searchParams }: PageProps<'/app/practice'>) {
  const sp = await searchParams;
  const { actor, db } = await pageCtx();
  const tracks = (actor.examTracks.length ? actor.examTracks : EXAMS) as Exam[];
  const exam = (tracks.includes(sp.exam as Exam) ? sp.exam : tracks[0]) as Exam;
  const [daily, usage, draw, filters, word, history] = await Promise.all([
    dailyQuestion(db, actor, exam), practiceUsage(db, actor.id), openDraw(db, actor), practiceFilters(db), wordOfTheDay(db), mistakes(db,actor),
  ]);
  const practiceExams = [...new Set(filters.map((f) => f.exam))].sort((a, b) => Number(!tracks.includes(a as Exam)) - Number(!tracks.includes(b as Exam)));

  return (
    <>
      <PageHeader title="Практика" description="Выберите способ подготовки и работайте над ошибками." />
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { href:'/app/practice/review', title:'Повторение ошибок', icon:RotateCcw, detail:history.length ? String(history.length) : 'Review' },
          { href:'/app/practice/flashcards', title:'Флеш-карты', icon:Layers, detail:'Словарь' },
          { href:'/app/duels', title:'Дуэли', icon:Swords, detail:'Внутри Pod' },
          { href:'/app/leaderboard', title:'Рейтинг Pod', icon:Trophy, detail:'Моя группа' },
        ].map(({href,title,icon:Icon,detail})=><Link key={href} href={href} className="card group flex min-h-28 flex-col p-4"><div className="flex items-center justify-between"><span className="grid size-9 place-items-center rounded-lg bg-mist-soft text-forest"><Icon className="size-5" aria-hidden /></span><ArrowUpRight className="size-4 text-subtle group-hover:text-forest" aria-hidden /></div><strong className="mt-3 text-sm">{title}</strong><span className="text-xs text-subtle">{detail}</span></Link>)}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="daily">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="daily" className="flex items-center gap-2 text-lg"><Sparkles className="size-5 text-forest" aria-hidden /> Вопрос дня</h2>
              {tracks.length > 1 ? (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Экзамен">
                  {tracks.map((t) => <Link key={t} href={`/app/practice?exam=${t}`} className="chip" aria-current={t === exam ? 'true' : undefined}>{t}</Link>)}
                </div>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-muted">Каждый день новый вопрос. Засчитывается первый ответ.</p>
            <div className="mt-5">
              {daily.question && daily.scheduleId ? (
                <DailyQuestion key={daily.scheduleId} scheduleId={daily.scheduleId} question={daily.question} initialReveal={daily.reveal} />
              ) : <EmptyState className="!py-8" title="Вопрос дня ещё не опубликован" text={`Команда Operations публикует вопросы по ${exam} в расписании.`} />}
            </div>
          </Card>

          <Card as="section" aria-labelledby="random-title" id="random">
            <h2 id="random-title" className="flex items-center gap-2 text-lg"><Target className="size-5 text-forest" aria-hidden /> Случайная практика</h2>
            <p className="mb-4 mt-1 text-sm text-muted">Осталось ответов сегодня: {usage.remaining} из {usage.limit}. Пропуск не расходует лимит.</p>
            {practiceExams.length ? (
              <RandomPractice initialDraw={draw} remaining={usage.remaining} limit={usage.limit} exams={practiceExams} filters={filters} defaultExam={practiceExams[0]} />
            ) : <EmptyState className="!py-8" title="Банк практики пока пуст" />}
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="word" className="workspace-thumbnail relative overflow-hidden">
            <h2 id="word" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-subtle"><BookA className="size-4 text-forest" aria-hidden /> Слово дня</h2>
            {word ? (
              <>
                <p className="mt-3 font-display text-4xl font-extrabold tracking-tight text-forest">{word.word}</p>
                <p className="mt-1 text-sm text-subtle">{[word.pronunciation, word.part_of_speech].filter(Boolean).join(' · ')}</p>
                {word.translation ? <p className="mt-3 font-semibold">{word.translation}</p> : null}
                <p className="mt-3 text-[0.95rem] text-ink">{word.definition}</p>
                {word.example ? <blockquote className="mt-3 border-l-2 border-mint pl-3 text-sm italic text-muted">{word.example}</blockquote> : null}
                <ActionForm className="mt-4" action={saveWordAction.bind(null,word.id,true)}><SubmitButton className="btn btn-secondary">Сохранить во флеш-карты</SubmitButton></ActionForm>
              </>
            ) : <p className="mt-3 text-sm text-muted">Словарь пока пуст.</p>}
          </Card>

          <Card as="section" aria-labelledby="hist">
            <h2 id="hist" className="text-lg">Повторение ошибок</h2>
            <Link href="/app/practice/review" className="btn btn-secondary mt-3">Открыть Review</Link>
            {history.length ? (
              <ul className="mt-3 divide-y divide-line">
                {history.slice(0,5).map((h) => (
                  <li key={h.attempt_id} className="flex items-start gap-3 py-2.5">
                    <Badge tone="neutral">Повторить</Badge>
                    <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm">{h.stem}</span><span className="text-xs text-subtle">{h.exam} · {h.topic||h.section}</span></span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">Нет вопросов для повторения.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
