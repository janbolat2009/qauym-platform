import Link from 'next/link';
import type { Metadata } from 'next';
import { CheckCircle2, MessageCircleQuestion, Plus, Search } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { listThreads } from '@/server/domain/community';
import { EXAMS } from '@/server/authz';
import { Badge, EmptyState, PageHeader } from '@/components/ui';
import { formatDate, plural } from '@/lib/time';

export const metadata: Metadata = { title: 'Вопросы и ответы' };
export const dynamic = 'force-dynamic';

export default async function QaPage({ searchParams }: PageProps<'/app/qa'>) {
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '');
  const f = { exam: pick('exam'), search: pick('q'), status: pick('status') };
  const { actor, db } = await pageCtx();
  const threads = await listThreads(db, actor, f);
  return (
    <>
      <PageHeader title="Вопросы и ответы" description="Задайте вопрос по учёбе — ответят участники и менторы. Автор может отметить лучший ответ."
        actions={<Link href="/app/qa/new" className="btn btn-primary"><Plus className="size-4" aria-hidden /> Задать вопрос</Link>} />
      <form className="card card-pad mb-6 grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end" role="search" aria-label="Поиск вопросов">
        <div className="field"><label className="label" htmlFor="qq">Поиск</label><input id="qq" name="q" defaultValue={f.search} className="input" placeholder="Ключевые слова" /></div>
        <div className="field"><label className="label" htmlFor="qexam">Экзамен</label>
          <select id="qexam" name="exam" defaultValue={f.exam} className="input"><option value="">Все</option>{EXAMS.map((e) => <option key={e}>{e}</option>)}<option value="GENERAL">Общее</option></select></div>
        <div className="field"><label className="label" htmlFor="qst">Статус</label>
          <select id="qst" name="status" defaultValue={f.status} className="input"><option value="">Все</option><option value="open">Без решения</option><option value="solved">Решённые</option></select></div>
        <button className="btn btn-secondary"><Search className="size-4" aria-hidden /> Найти</button>
      </form>
      {threads.length ? (
        <ul className="card divide-y divide-line">
          {threads.map((t) => (
            <li key={t.id}>
              <Link href={`/app/qa/${t.id}`} className="flex gap-4 px-4 py-4 hover:bg-mist-soft/40 sm:px-5">
                <div className="hidden w-16 shrink-0 text-center sm:block">
                  <p className="tabular font-display text-xl font-extrabold text-forest">{t.answers}</p>
                  <p className="text-[0.7rem] text-subtle">{plural(t.answers, 'ответ', 'ответа', 'ответов')}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{t.title}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-subtle">
                    <Badge tone="neutral">{t.exam === 'GENERAL' ? 'Общее' : t.exam}</Badge>
                    {t.topic ? <Badge tone="neutral">{t.topic}</Badge> : null}
                    {t.status === 'solved' ? <Badge tone="success" icon={CheckCircle2}>Решено</Badge> : null}
                    {t.audience === 'pod' ? <Badge tone="info">Только Pod</Badge> : null}
                    <span>{t.author} · {formatDate(t.created_at)}</span>
                    <span className="sm:hidden">· {t.answers} {plural(t.answers, 'ответ', 'ответа', 'ответов')}</span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={MessageCircleQuestion} title="Вопросов не найдено" action={<Link href="/app/qa/new" className="btn btn-primary">Задать первый вопрос</Link>} />}
    </>
  );
}
