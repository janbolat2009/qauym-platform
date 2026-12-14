import type { Metadata } from 'next';
import { Star } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { can, isOps } from '@/server/authz';
import { feedbackForOps } from '@/server/domain/support';
import { archiveFeedbackAction } from '@/app/actions/staff';
import { OpsTabs } from '@/components/ops-tabs';
import { ActionForm, SubmitButton } from '@/components/forms';
import { LinkTabs } from '@/components/client';
import { EmptyState, ExamBadge, PageHeader } from '@/components/ui';
import { Notice } from '@/components/staff-ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Отзывы · Operations' };
export const dynamic = 'force-dynamic';

export default async function OpsFeedback({ searchParams }: PageProps<'/app/ops/feedback'>) {
  const sp = await searchParams;
  const archived = sp.view === 'archive';
  const { actor, db } = await staffCtx((a) => can(a, 'ops.feedback.read'));
  const list = await feedbackForOps(db, actor, archived);
  return (
    <>
      <PageHeader title="Отзывы о Pod" back={{ href: '/app/ops', label: 'Operations' }} />
      <OpsTabs limited={!isOps(actor)} />
      <Notice>Отзывы видят только Operations. Менторы их не видят — не пересылайте текст с именем автора.</Notice>
      <LinkTabs param="view" layoutId="fb-tab" className="mt-4" tabs={[{ value: 'new', label: 'Новые', href: '/app/ops/feedback' }, { value: 'archive', label: 'Архив', href: '/app/ops/feedback?view=archive' }]} />
      {list.length ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((f) => (
            <li key={f.id} className="card card-pad flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2"><ExamBadge exam={f.exam} /><span className="font-semibold">{f.exam} Pod {f.number}</span></span>
                {f.rating ? <span className="flex items-center gap-0.5" aria-label={`Оценка ${f.rating} из 5`}>{Array.from({ length: 5 }, (_, i) => <Star key={i} className={i < f.rating ? 'size-4 fill-warning text-warning' : 'size-4 text-line-strong'} aria-hidden />)}</span> : null}
              </div>
              <p className="prose-plain mt-3 flex-1 whitespace-pre-line text-sm">{f.body}</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-subtle">
                <span>{f.author} · {formatDateTime(f.created_at)}</span>
                {!archived && can(actor, 'ops.feedback.archive') ? <ActionForm action={archiveFeedbackAction.bind(null, f.id)}><SubmitButton className="btn btn-ghost btn-sm">В архив</SubmitButton></ActionForm> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState title={archived ? 'Архив пуст' : 'Новых отзывов нет'} />}
    </>
  );
}
