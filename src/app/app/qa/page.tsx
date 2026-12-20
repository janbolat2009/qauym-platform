import Link from 'next/link';
import Form from 'next/form';
import type { Metadata } from 'next';
import { CheckCircle2, ChevronRight, MessageCircleQuestion, Plus, Search } from 'lucide-react';
import { pageCtx, requestLanguage } from '@/server/page';
import { listThreads } from '@/server/domain/community';
import { EXAMS } from '@/server/authz';
import { Badge, EmptyState, PageHeader } from '@/components/ui';
import { localeFor, translate } from '@/lib/interface-language';

export const metadata: Metadata = { title: 'Вопросы и ответы' };
export const dynamic = 'force-dynamic';

export default async function QaPage({ searchParams }: PageProps<'/app/qa'>) {
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '');
  const f = { exam: pick('exam'), search: pick('q'), status: pick('status') };
  const [{ actor, db }, language] = await Promise.all([pageCtx(), requestLanguage()]);
  const t = (value: string) => translate(language, value);
  const date = new Intl.DateTimeFormat(localeFor(language), { day: 'numeric', month: 'short', timeZone: 'Asia/Almaty' });
  const threads = await db.asUser(actor.id, (q) => listThreads(q, actor, f));
  return (
    <>
      <PageHeader title={t('Вопросы и ответы')}
        actions={<Link href="/app/qa/new" className="btn btn-primary"><Plus className="size-4" aria-hidden /> {t('Задать вопрос')}</Link>} />
      <Form action="/app/qa" replace scroll={false} className="card card-pad mb-5 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end" role="search" aria-label={t('Поиск')}>
        <div className="field"><label className="label" htmlFor="qq">{t('Поиск')}</label><input id="qq" name="q" defaultValue={f.search} className="input" placeholder={t('Ключевые слова')} /></div>
        <div className="field"><label className="label" htmlFor="qexam">{t('Экзамен')}</label>
          <select id="qexam" name="exam" defaultValue={f.exam} className="input"><option value="">{t('Все')}</option>{EXAMS.map((e) => <option key={e}>{e}</option>)}<option value="GENERAL">{t('Общее')}</option></select></div>
        <div className="field"><label className="label" htmlFor="qst">{t('Статус')}</label>
          <select id="qst" name="status" defaultValue={f.status} className="input"><option value="">{t('Все')}</option><option value="open">{t('Без решения')}</option><option value="solved">{t('Решённые')}</option></select></div>
        <button className="btn btn-secondary"><Search className="size-4" aria-hidden /> {t('Найти')}</button>
      </Form>
      {threads.length ? (
        <ul className="card divide-y divide-line">
          {threads.map((thread) => (
            <li key={thread.id}>
              <Link href={`/app/qa/${thread.id}`} className="row-link items-start gap-3 sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="wrap-break-word font-semibold text-ink">{thread.title}</p>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-subtle">
                    <Badge tone="neutral">{thread.exam === 'GENERAL' ? t('Общее') : thread.exam}</Badge>
                    {thread.topic && <span className="min-w-0 wrap-break-word">{thread.topic}</span>}
                    {thread.status === 'solved' && <Badge tone="success" icon={CheckCircle2}>{t('Решено')}</Badge>}
                    {thread.audience === 'pod' && <Badge tone="info">{t('Только Pod')}</Badge>}
                  </div>
                  <p className="mt-2 wrap-break-word text-xs text-muted">{thread.author} · {date.format(new Date(thread.created_at))}</p>
                </div>
                <span className="tabular rounded-md bg-mist-soft px-2 py-0.5 text-xs font-semibold text-forest"
                  aria-label={`${t('Число ответов')}: ${thread.answers}`}>{thread.answers}</span>
                <ChevronRight className="mt-0.5 hidden size-4 shrink-0 text-subtle sm:block" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={MessageCircleQuestion} title={t('Вопросов не найдено')} action={<Link href="/app/qa/new" className="btn btn-primary">{t('Задать вопрос')}</Link>} />}
    </>
  );
}
