import Link from 'next/link';
import type { Metadata } from 'next';
import { LifeBuoy, MessageSquareHeart, Ticket } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { podsForActor } from '@/server/domain/pods';
import { myAssignments } from '@/server/domain/assignments';
import { myFeedback, myHelpRequests, myTickets, TICKET_CATEGORY, TICKET_STATUS } from '@/server/domain/support';
import { feedbackAction, helpRequestAction, ticketAction } from '@/app/actions/study';
import { ActionForm, SubmitButton } from '@/components/forms';
import { LinkTabs } from '@/components/client';
import { Badge, Card, EmptyState, PageHeader, SelectField, TextArea, TextField } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Помощь и поддержка' };
export const dynamic = 'force-dynamic';

const TABS = [
  { value: 'mentor', label: 'Помощь ментора' },
  { value: 'support', label: 'Поддержка' },
  { value: 'feedback', label: 'Отзыв о Pod' },
];

export default async function HelpPage({ searchParams }: PageProps<'/app/help'>) {
  const sp = await searchParams;
  const tab = TABS.some((t) => t.value === sp.tab) ? (sp.tab as string) : 'mentor';
  const { actor, db } = await pageCtx();
  const [pods, assignments, requests, tickets, feedback] = await Promise.all([
    podsForActor(db, actor), myAssignments(db, actor, { limit: 40 }), myHelpRequests(db, actor), myTickets(db, actor), myFeedback(db, actor),
  ]);
  const memberPods = pods.filter((p) => p.myRole === 'member' && !p.archived);
  const pre = { pod: typeof sp.pod === 'string' ? sp.pod : memberPods[0]?.id, assignment: typeof sp.assignment === 'string' ? sp.assignment : '' };

  return (
    <>
      <PageHeader title="Помощь и поддержка" description="Вопрос по учёбе — ментору вашего Pod. Технические и организационные вопросы — в поддержку." />
      <LinkTabs param="tab" layoutId="help-tab" tabs={TABS.map((t) => ({ ...t, href: `/app/help?tab=${t.value}` }))} />

      {tab === 'mentor' ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
          <Card as="section" aria-labelledby="new-help">
            <h2 id="new-help" className="flex items-center gap-2 text-lg"><LifeBuoy className="size-5 text-forest" aria-hidden /> Попросить помощи</h2>
            {memberPods.length ? (
              <ActionForm action={helpRequestAction} className="mt-4 grid gap-4">
                <SelectField label="Pod" name="podId" required defaultValue={pre.pod} options={memberPods.map((p) => ({ value: p.id, label: `${p.name}${p.mentor ? ` · ${p.mentor.name}` : ''}` }))} />
                <SelectField label="Задание (необязательно)" name="assignmentId" defaultValue={pre.assignment}
                  options={[{ value: '', label: 'Не связано с заданием' }, ...assignments.filter((a) => memberPods.some((p) => p.id === a.podId)).map((a) => ({ value: a.id, label: `${a.title} · ${a.podName}` }))]} />
                <TextArea label="Что случилось?" name="description" required rows={5} maxLength={4000} hint="Опишите, где застряли. Ментор увидит запрос в своём рабочем пространстве." />
                <SubmitButton pendingLabel="Отправляем…">Отправить ментору</SubmitButton>
              </ActionForm>
            ) : <p className="mt-2 text-sm text-muted">Запрос ментору можно отправить, когда вы состоите в Pod. Пока напишите в поддержку.</p>}
          </Card>
          <Card as="section" aria-labelledby="my-help">
            <h2 id="my-help" className="text-lg">Мои запросы</h2>
            {requests.length ? (
              <ul className="mt-3 divide-y divide-line">
                {requests.map((h) => (
                  <li key={h.id}>
                    <Link href={`/app/help/requests/${h.id}`} className="flex items-center gap-3 py-3 hover:text-forest">
                      <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-semibold">{h.assignment_title ?? h.description}</span><span className="text-xs text-subtle">{h.exam} Pod {h.number} · {formatDateTime(h.created_at)}</span></span>
                      <Badge tone={h.status === 'resolved' ? 'success' : 'info'}>{h.status === 'resolved' ? 'Закрыт' : 'Открыт'}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState className="mt-3 !py-8" title="Запросов пока нет" />}
          </Card>
        </div>
      ) : null}

      {tab === 'support' ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
          <Card as="section" aria-labelledby="new-ticket">
            <h2 id="new-ticket" className="flex items-center gap-2 text-lg"><Ticket className="size-5 text-forest" aria-hidden /> Новое обращение</h2>
            <ActionForm action={ticketAction} className="mt-4 grid gap-4">
              <SelectField label="Категория" name="category" required options={Object.entries(TICKET_CATEGORY).map(([value, label]) => ({ value, label }))} />
              <TextField label="Тема" name="subject" required minLength={3} maxLength={160} />
              <TextArea label="Описание" name="body" required rows={5} maxLength={4000} hint="Не указывайте пароли и платёжные данные." />
              <SubmitButton pendingLabel="Отправляем…">Отправить обращение</SubmitButton>
            </ActionForm>
          </Card>
          <Card as="section" aria-labelledby="my-tickets">
            <h2 id="my-tickets" className="text-lg">Мои обращения</h2>
            {tickets.length ? (
              <ul className="mt-3 divide-y divide-line">
                {tickets.map((t) => (
                  <li key={t.id}>
                    <Link href={`/app/help/tickets/${t.id}`} className="flex items-center gap-3 py-3 hover:text-forest">
                      <span className="tabular w-12 shrink-0 text-sm text-subtle">№{t.number}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{t.subject}</span><span className="text-xs text-subtle">{TICKET_CATEGORY[t.category]} · обновлено {formatDateTime(t.updated_at)}</span></span>
                      <Badge tone={t.status === 'resolved' ? 'success' : t.status === 'waiting' ? 'warning' : 'info'}>{TICKET_STATUS[t.status]}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState className="mt-3 !py-8" title="Обращений пока нет" />}
          </Card>
        </div>
      ) : null}

      {tab === 'feedback' ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
          <Card as="section" aria-labelledby="new-fb">
            <h2 id="new-fb" className="flex items-center gap-2 text-lg"><MessageSquareHeart className="size-5 text-forest" aria-hidden /> Отзыв о Pod</h2>
            <p className="mt-1 text-sm text-muted">Отзыв конфиденциален: его видит только команда Operations. Ментор его не видит.</p>
            {pods.filter((p) => p.myRole === 'member').length ? (
              <ActionForm action={feedbackAction} resetOnSuccess className="mt-4 grid gap-4">
                <SelectField label="Pod" name="podId" defaultValue={pre.pod} required options={pods.filter((p) => p.myRole === 'member').map((p) => ({ value: p.id, label: p.name }))} />
                <fieldset>
                  <legend className="label">Оценка (необязательно)</legend>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label key={n} className="chip cursor-pointer has-[:checked]:border-forest has-[:checked]:bg-forest has-[:checked]:text-white">
                        <input type="radio" name="rating" value={n} className="sr-only" /> {n}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <TextArea label="Отзыв" name="body" required rows={5} maxLength={4000} />
                <SubmitButton pendingLabel="Отправляем…">Отправить отзыв</SubmitButton>
              </ActionForm>
            ) : <p className="mt-2 text-sm text-muted">Отзыв можно оставить о Pod, в котором вы состоите.</p>}
          </Card>
          <Card as="section" aria-labelledby="my-fb">
            <h2 id="my-fb" className="text-lg">Мои отзывы</h2>
            {feedback.length ? (
              <ul className="mt-3 divide-y divide-line">
                {feedback.map((f) => (
                  <li key={f.id} className="py-3">
                    <p className="text-xs text-subtle">{f.exam} Pod {f.number} · {formatDateTime(f.created_at)}{f.rating ? ` · оценка ${f.rating}/5` : ''}</p>
                    <p className="prose-plain mt-1 line-clamp-3 text-sm">{f.body}</p>
                  </li>
                ))}
              </ul>
            ) : <EmptyState className="mt-3 !py-8" title="Вы ещё не оставляли отзывов" />}
          </Card>
        </div>
      ) : null}
    </>
  );
}
