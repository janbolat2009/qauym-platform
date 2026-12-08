import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExternalLink } from 'lucide-react';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { getLesson } from '@/server/domain/lessons';
import { Badge, Card, ExamBadge, KeyValue, PageHeader } from '@/components/ui';
import { formatDate } from '@/lib/time';
import { CompleteButton } from '../complete-button';

export const metadata: Metadata = { title: 'Урок' };
export const dynamic = 'force-dynamic';

const PROVIDERS: Record<string, string> = { youtube: 'YouTube', vimeo: 'Vimeo', loom: 'Loom', gdrive: 'Google Drive', external: 'Внешняя ссылка', upload: 'Файл' };

export default async function LessonPage({ params }: PageProps<'/app/lessons/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { lesson: l, resources, embedUrl } = await orNotFound(getLesson(db, actor, id));
  return (
    <>
      <PageHeader eyebrow={<span className="flex gap-1.5"><ExamBadge exam={l.exam} />{l.section ? <Badge tone="neutral">{l.section}</Badge> : null}</span>} title={l.title} back={{ href: '/app/lessons', label: 'Уроки' }} />
      <div className="grid gap-5 xl:grid-cols-[1.8fr_1fr]">
        <div className="grid content-start gap-5">
          <div className="card overflow-hidden">
            {embedUrl ? (
              <div className="aspect-video bg-ink">
                <iframe src={embedUrl} title={`Видео: ${l.title}`} className="size-full" loading="lazy"
                  allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
              </div>
            ) : (
              <div className="grid aspect-video place-items-center bg-forest-deep p-6 text-center text-ivory">
                <div>
                  <p className="font-semibold">{l.provider === 'upload' ? 'Видео-файл хранится в файловом хранилище' : 'Это видео открывается на внешнем сайте'}</p>
                  {l.video_url ? <a href={l.video_url} target="_blank" rel="noopener noreferrer" className="btn btn-mint mt-4">Открыть видео <ExternalLink className="size-4" aria-hidden /></a>
                    : <p className="mt-2 text-sm text-ivory/75">Файловое хранилище не подключено в этой конфигурации.</p>}
                </div>
              </div>
            )}
          </div>
          {l.description ? <Card><div className="prose-plain text-[0.95rem] text-ink">{l.description}</div></Card> : null}
        </div>
        <div className="grid content-start gap-5">
          <Card>
            <KeyValue items={[
              ['Источник', PROVIDERS[l.provider] ?? l.provider],
              ['Опубликовано', formatDate(l.published_at, { year: true })],
              ...(l.mentor_name ? [['Ментор', l.mentor_name] as [string, string]] : []),
              ...(l.duration_sec ? [['Длительность', `${Math.round(l.duration_sec / 60)} мин`] as [string, string]] : []),
            ]} />
            <div className="mt-5 border-t border-line pt-4">
              <CompleteButton lessonId={l.id} done={Boolean(l.completed_at)} />
              <p className="mt-2 text-xs text-subtle">Встроенные плееры YouTube/Vimeo/Loom не передают нам позицию просмотра, поэтому урок отмечается вручную.</p>
            </div>
          </Card>
          {resources.length ? (
            <Card as="section" aria-labelledby="res">
              <h2 id="res" className="text-lg">Материалы</h2>
              <ul className="mt-3 grid gap-2">
                {resources.map((r) => <li key={r.id}><a href={r.url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1.5">{r.title} <ExternalLink className="size-3.5" aria-hidden /></a></li>)}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
