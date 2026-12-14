import Link from 'next/link';
import type { Metadata } from 'next';
import { CheckCircle2, PlayCircle, Search } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { lessonFacets, listLessons } from '@/server/domain/lessons';
import { EXAMS } from '@/server/authz';
import { Badge, EmptyState, ExamBadge, PageHeader } from '@/components/ui';
import { formatDate } from '@/lib/time';

export const metadata: Metadata = { title: 'Уроки' };
export const dynamic = 'force-dynamic';

const KINDS: Record<string, string> = { lesson: 'Урок', recording: 'Запись встречи', webinar: 'Вебинар' };

export default async function LessonsPage({ searchParams }: PageProps<'/app/lessons'>) {
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '');
  const f = { exam: pick('exam'), section: pick('section'), search: pick('q'), kind: pick('kind') };
  const { actor, db } = await pageCtx();
  const [lessons, facets] = await Promise.all([listLessons(db, actor, f), lessonFacets(db)]);
  const sections = [...new Set(facets.filter((x) => !f.exam || x.exam === f.exam).map((x) => x.section))];

  return (
    <>
      <PageHeader title="Уроки и материалы" description="Видео-уроки, записи встреч и вебинары по вашим направлениям." />
      <form className="card card-pad mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end" role="search" aria-label="Поиск уроков">
        <div className="field">
          <label className="label" htmlFor="lq">Поиск</label>
          <input id="lq" name="q" defaultValue={f.search} className="input" placeholder="Тема, название…" />
        </div>
        <div className="field">
          <label className="label" htmlFor="lexam">Экзамен</label>
          <select id="lexam" name="exam" defaultValue={f.exam} className="input"><option value="">Все</option>{EXAMS.map((e) => <option key={e}>{e}</option>)}</select>
        </div>
        <div className="field">
          <label className="label" htmlFor="lsec">Раздел</label>
          <select id="lsec" name="section" defaultValue={f.section} className="input"><option value="">Все</option>{sections.map((s) => <option key={s}>{s}</option>)}</select>
        </div>
        <div className="field">
          <label className="label" htmlFor="lkind">Тип</label>
          <select id="lkind" name="kind" defaultValue={f.kind} className="input"><option value="">Все</option>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <button className="btn btn-primary"><Search className="size-4" aria-hidden /> Найти</button>
      </form>
      {lessons.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {lessons.map((l) => (
            <li key={l.id}>
              <Link href={`/app/lessons/${l.id}`} className="card group flex h-full flex-col overflow-hidden transition-shadow duration-150 hover:shadow-lift">
                <div className="workspace-thumbnail relative grid aspect-video place-items-center overflow-hidden">
                  <svg aria-hidden viewBox="0 0 200 112" className="absolute inset-0 size-full text-forest/15" fill="none" stroke="currentColor"><circle cx="160" cy="20" r="60" /><circle cx="160" cy="20" r="36" strokeDasharray="2 4" /><path d="M0 92 Q70 12 200 85" /></svg>
                  <span className="absolute left-4 top-3 font-display text-3xl font-extrabold text-forest/70">{l.exam}</span>
                  <span className="relative grid size-14 place-items-center rounded-full bg-white/90 shadow-soft transition-transform duration-200 group-hover:scale-110"><PlayCircle className="size-8" aria-hidden /></span>
                  {l.duration_sec ? <span className="absolute bottom-3 right-3 rounded-md bg-forest-deep px-2 py-1 text-xs font-semibold text-white">{Math.round(l.duration_sec/60)} мин</span>:null}
                  {l.completed_at ? <span className="absolute right-3 top-3"><Badge tone="success" icon={CheckCircle2}>Просмотрено</Badge></span> : null}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex flex-wrap gap-1.5"><ExamBadge exam={l.exam} />{l.section ? <Badge tone="neutral">{l.section}</Badge> : null}<Badge tone="info">{KINDS[l.kind] ?? l.kind}</Badge></div>
                  <h2 className="mt-2 text-base font-semibold leading-snug group-hover:text-forest">{l.title}</h2>
                  <p className="mt-auto pt-3 text-xs text-subtle">{l.mentor_name ? `${l.mentor_name} · ` : ''}{formatDate(l.published_at)}{l.duration_sec ? ` · ${Math.round(l.duration_sec / 60)} мин` : ''}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={PlayCircle} title="Уроков не найдено" text="Попробуйте изменить фильтры или поисковый запрос." />}
    </>
  );
}
