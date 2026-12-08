import Link from 'next/link';
import type { Metadata } from 'next';
import { Search } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { listLessons } from '@/server/domain/lessons';
import { listThreads } from '@/server/domain/community';
import { myAssignments } from '@/server/domain/assignments';
import { Card, EmptyState, PageHeader, SubmissionBadge } from '@/components/ui';

export const metadata: Metadata = { title: 'Поиск' };
export const dynamic = 'force-dynamic';

export default async function SearchPage({ searchParams }: PageProps<'/app/search'>) {
  const sp = await searchParams;
  const term = (typeof sp.q === 'string' ? sp.q : '').trim().slice(0, 80);
  const { actor, db } = await pageCtx();
  const [lessons, threads, assignments] = term.length >= 2
    ? await Promise.all([listLessons(db, actor, { search: term }), listThreads(db, actor, { search: term }), myAssignments(db, actor)])
    : [[], [], []];
  const lower = term.toLowerCase();
  const asg = assignments.filter((a) => a.title.toLowerCase().includes(lower)).slice(0, 10);
  const total = lessons.length + threads.length + asg.length;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Поиск" />
      <form role="search" className="mb-6 flex gap-2" action="/app/search">
        <label htmlFor="sq" className="sr-only">Что ищем</label>
        <input id="sq" name="q" defaultValue={term} className="input flex-1" placeholder="Уроки, вопросы, задания…" autoFocus minLength={2} />
        <button className="btn btn-primary"><Search className="size-4" aria-hidden /> Найти</button>
      </form>
      {term.length < 2 ? <p className="text-sm text-muted">Введите минимум 2 символа.</p> : total === 0 ? <EmptyState icon={Search} title={`По запросу «${term}» ничего не найдено`} /> : (
        <div className="grid gap-5">
          {asg.length ? <Group title="Задания">{asg.map((a) => <li key={a.id}><Link href={`/app/assignments/${a.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-mist-soft/40"><span className="flex-1 text-sm font-semibold">{a.title} <span className="font-normal text-subtle">· {a.podName}</span></span><SubmissionBadge status={a.status} /></Link></li>)}</Group> : null}
          {lessons.length ? <Group title="Уроки">{lessons.slice(0, 10).map((l) => <li key={l.id}><Link href={`/app/lessons/${l.id}`} className="block px-4 py-3 text-sm font-semibold hover:bg-mist-soft/40">{l.title} <span className="font-normal text-subtle">· {l.exam}{l.section ? ` · ${l.section}` : ''}</span></Link></li>)}</Group> : null}
          {threads.length ? <Group title="Вопросы и ответы">{threads.slice(0, 10).map((t) => <li key={t.id}><Link href={`/app/qa/${t.id}`} className="block px-4 py-3 text-sm font-semibold hover:bg-mist-soft/40">{t.title} <span className="font-normal text-subtle">· {t.answers} отв.</span></Link></li>)}</Group> : null}
        </div>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-subtle">{title}</h2><Card className="!p-0"><ul className="divide-y divide-line">{children}</ul></Card></section>;
}
