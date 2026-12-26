import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExternalLink, PlayCircle, Video } from 'lucide-react';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { getEvent, KIND_LABELS, type EventKind } from '@/server/domain/events';
import { registrationAction } from '@/app/actions/study';
import { ActionForm, SubmitButton } from '@/components/forms';
import { AttendanceBadge, Badge, Card, KeyValue, PageHeader } from '@/components/ui';
import { formatDate, formatTime, KZ_TZ_LABEL, relativeFromNow } from '@/lib/time';

export const metadata: Metadata = { title: 'Событие' };
export const dynamic = 'force-dynamic';

export default async function EventPage({ params }: PageProps<'/app/calendar/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { actor, db } = await pageCtx();
  const { event: e, resources, recordings, canManage } = await orNotFound(getEvent(db, actor, id));
  const cancelled = e.status === 'cancelled';
  const now = new Date();
  const past = new Date(e.ends_at) < now;
  const live = new Date(e.starts_at) <= new Date(now.getTime() + 15 * 60_000) && !past;

  return (
    <>
      <PageHeader
        eyebrow={e.audience === 'core' ? 'Core team' : KIND_LABELS[e.kind as EventKind]}
        title={e.title}
        back={{ href: '/app/calendar', label: 'Календарь' }}
        actions={canManage && e.pod_id ? <Link href={`/app/mentor/${e.pod_id}/meetings/${e.id}`} className="btn btn-secondary">Посещаемость и управление</Link>
          : canManage && e.audience === 'core' ? <Link href="/app/org/core" className="btn btn-secondary">Расписание core team</Link> : null}
      />
      {cancelled ? (
        <div className="mb-5 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-ink" role="status">
          <strong>Событие отменено.</strong> {e.cancel_reason ? `Причина: ${e.cancel_reason}.` : ''}
          {e.rescheduled_to ? <> <Link className="link" href={`/app/calendar/${e.rescheduled_to}`}>Перенесено — открыть новое время</Link></> : null}
        </div>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card as="section" aria-labelledby="details">
          <h2 id="details" className="sr-only">Подробности</h2>
          <KeyValue items={[
            ['Когда', <span key="w" className="tabular inline-block first-letter:uppercase">{formatDate(e.starts_at, { weekday: true })}, {formatTime(e.starts_at)}–{formatTime(e.ends_at)}</span>],
            ['Часовой пояс', KZ_TZ_LABEL],
            ['Формат', e.meeting_format==='offline'?'Офлайн · '+e.location:e.meeting_format==='online'||e.meeting_url?'Онлайн':'Уточняется'],
            ...(e.pod_exam ? [['Pod', `${e.pod_exam} Pod ${e.pod_number}`] as [string, string]] : []),
            ...(e.organizer_name ? [['Организатор', e.organizer_name] as [string, string]] : []),
          ]} />
          {e.description ? <div className="prose-plain mt-5 border-t border-line pt-5 text-[0.95rem] text-ink">{e.description}</div> : null}
          {resources.length ? (
            <div className="mt-5">
              <h3 className="text-sm font-semibold text-subtle">Материалы</h3>
              <ul className="mt-2 grid gap-2">
                {resources.map((r) => <li key={r.id}><a href={r.url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1.5">{r.title} <ExternalLink className="size-3.5" aria-hidden /></a></li>)}
              </ul>
            </div>
          ) : null}
          {recordings.length ? (
            <div className="mt-5">
              <h3 className="text-sm font-semibold text-subtle">Запись</h3>
              <ul className="mt-2 grid gap-2">
                {recordings.map((r) => <li key={r.id}><Link href={`/app/lessons/${r.id}`} className="link inline-flex items-center gap-1.5"><PlayCircle className="size-4" aria-hidden /> {r.title}</Link></li>)}
              </ul>
            </div>
          ) : null}
        </Card>

        <Card as="section" aria-labelledby="join" className="content-start">
          <h2 id="join" className="text-lg">{past ? 'Событие прошло' : 'Подключение'}</h2>
          {!cancelled && !past ? <p className="mt-1 text-sm text-muted">Начало {relativeFromNow(e.starts_at)}.</p> : null}
          {!cancelled && !past && e.meeting_url ? (
            <a href={e.meeting_url} target="_blank" rel="noopener noreferrer" className={`btn ${live ? 'btn-primary' : 'btn-secondary'} mt-4 w-full`}>
              <Video className="size-4" aria-hidden /> Подключиться к встрече
            </a>
          ) : null}
          {!cancelled && !past && !e.meeting_url && e.meeting_format!=='offline' ? <p className="mt-3 rounded-2xl bg-mist-soft/70 p-3 text-sm text-muted">Ссылку на встречу добавит организатор. Мы пришлём уведомление за час до начала.</p> : null}
          {e.kind === 'pod_meeting' && e.my_attendance ? <div className="mt-4"><span className="text-sm text-subtle">Ваша посещаемость: </span><AttendanceBadge status={e.my_attendance} /></div> : null}
          {e.kind === 'pod_meeting' && past && !e.my_attendance && !canManage ? <div className="mt-4"><span className="text-sm text-subtle">Ваша посещаемость: </span><AttendanceBadge status="unmarked" /></div> : null}
          {e.requires_registration && !cancelled && !past ? (
            <div className="mt-5 border-t border-line pt-4">
              <p className="text-sm font-semibold">Регистрация</p>
              <p className="mt-1 text-sm text-muted">{e.my_registration === 'going' ? 'Вы записаны.' : e.my_registration === 'not_going' ? 'Вы отказались от участия.' : 'Отметьте, придёте ли вы.'}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {e.my_registration !== 'going' ? (
                  <ActionForm action={registrationAction.bind(null, e.id, true)}><SubmitButton className="btn btn-primary btn-sm">Я приду</SubmitButton></ActionForm>
                ) : null}
                {e.my_registration !== 'not_going' ? (
                  <ActionForm action={registrationAction.bind(null, e.id, false)}><SubmitButton className="btn btn-secondary btn-sm">Не смогу</SubmitButton></ActionForm>
                ) : null}
              </div>
            </div>
          ) : null}
          {cancelled ? <Badge tone="danger" className="mt-3">Отменено</Badge> : null}
        </Card>
      </div>
    </>
  );
}
