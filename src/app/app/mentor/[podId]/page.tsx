import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageCtx, orNotFound, isUuid } from '@/server/page';
import { getPod, podRoster } from '@/server/domain/pods';
import { plansForPod, podAssignments } from '@/server/domain/assignments';
import { podMeetings } from '@/server/domain/events';
import { currentCycle, reportFor, reportHistory } from '@/server/domain/reports';
import { podHelpRequests } from '@/server/domain/support';
import { podPoints } from '@/server/domain/pod-points';
import { randomUUID } from 'node:crypto';
import { canManagePod } from '@/server/authz';
import {
  closeAssignmentAction, createMeetingAction, issueAssignmentAction, lessonAction, awardPodPointsAction, reportAction, savePlanAction,
} from '@/app/actions/staff';
import { announcementAction } from '@/app/actions/org';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { LinkTabs } from '@/components/client';
import { Avatar, Badge, Card, EmptyState, ExamBadge, PageHeader, TextArea, TextField } from '@/components/ui';
import { MaterialFields, Notice } from '@/components/staff-ui';
import { addDays, fromNow, formatDate, formatDateTime, formatDayKey, kzWeekStart, toKzLocalInput } from '@/lib/time';

export const metadata: Metadata = { title: 'Pod · ментор' };
export const dynamic = 'force-dynamic';

const TABS = [
  ['overview', 'Обзор'], ['plan', 'План недели'], ['assignments', 'Задания'], ['meetings', 'Встречи'],
  ['lessons', 'Записи и материалы'], ['report', 'Отчёт'], ['help', 'Помощь'], ['rating', 'Баллы'], ['announcements','Объявления'],
] as const;

export default async function MentorPod({ params, searchParams }: PageProps<'/app/mentor/[podId]'>) {
  const { podId } = await params;
  if (!isUuid(podId)) notFound();
  const sp = await searchParams;
  const tab = TABS.some(([v]) => v === sp.tab) ? (sp.tab as string) : 'overview';
  const { actor, db } = await pageCtx();
  if (!canManagePod(actor, podId)) notFound();
  const pod = await orNotFound(getPod(db, actor, podId));
  const path = `/app/mentor/${podId}`;
  const thisWeek = kzWeekStart();

  return (
    <>
      <PageHeader eyebrow={<ExamBadge exam={pod.exam} />} title={pod.name} back={{ href: '/app/mentor', label: 'Рабочее пространство' }}
        actions={<Link href={`/app/pods/${podId}`} className="btn btn-secondary">Как видят участники</Link>} />
      <LinkTabs param="tab" layoutId="mentor-tab" tabs={TABS.map(([value, label]) => ({ value, label, href: `${path}?tab=${value}` }))} />

      {tab === 'overview' ? await (async () => {
        const [roster, help, asg] = await Promise.all([podRoster(db, podId), podHelpRequests(db, actor, podId), podAssignments(db, actor, podId)]);
        const stats = await db.query(
          `select pm.user_id,
                  (select count(*)::int from assignment_recipients r join assignments a on a.id=r.assignment_id where r.user_id=pm.user_id and a.pod_id=$1) as assigned,
                  (select count(*)::int from submissions s join assignments a on a.id=s.assignment_id where s.user_id=pm.user_id and a.pod_id=$1) as submitted,
                  (select count(*)::int from attendance at join events e on e.id=at.event_id where at.user_id=pm.user_id and e.pod_id=$1 and at.status='present') as present,
                  (select max(answered_at) from attempts at where at.user_id=pm.user_id) as last_practice
             from pod_memberships pm where pm.pod_id=$1 and pm.left_at is null`, [podId]);
        const st = new Map(stats.map((s) => [s.user_id, s]));
        return (
          <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
            <Card as="section" aria-labelledby="roster" className="!p-0 overflow-hidden">
              <h2 id="roster" className="px-5 pt-5 text-lg">Участники ({roster.length})</h2>
              {roster.length ? (
                <table className="table mt-2">
                  <thead><tr><th scope="col">Участник</th><th scope="col" className="text-right">Сдано</th><th scope="col" className="hidden text-right sm:table-cell">Был(а) на встречах</th><th scope="col" className="hidden md:table-cell">Практика</th></tr></thead>
                  <tbody>{roster.map((m) => { const s = st.get(m.user_id); return (
                    <tr key={m.user_id}>
                      <td><span className="flex items-center gap-2"><Avatar name={m.display_name} url={m.avatar_url} size={28} />{m.display_name}</span></td>
                      <td className="tabular text-right">{s?.submitted ?? 0}/{s?.assigned ?? 0}</td>
                      <td className="tabular hidden text-right sm:table-cell">{s?.present ?? 0}</td>
                      <td className="hidden text-sm text-muted md:table-cell">{s?.last_practice ? formatDate(s.last_practice) : '—'}</td>
                    </tr>); })}</tbody>
                </table>
              ) : <p className="px-5 pb-5 text-sm text-muted">В Pod пока нет участников.</p>}
            </Card>
            <div className="grid content-start gap-5">
              <Card><h2 className="text-lg">Открытые запросы помощи</h2><p className="tabular mt-2 font-display text-3xl font-extrabold">{help.filter((h) => h.status === 'open').length}</p><Link className="link text-sm" href={`${path}?tab=help`}>Открыть</Link></Card>
              <Card><h2 className="text-lg">Открытые задания</h2><p className="tabular mt-2 font-display text-3xl font-extrabold">{asg.filter((a) => a.status === 'open').length}</p><Link className="link text-sm" href={`${path}?tab=assignments`}>Открыть</Link></Card>
            </div>
          </div>
        );
      })() : null}

      {tab === 'plan' ? await (async () => {
        const plans = await plansForPod(db, actor, podId);
        const week = typeof sp.week === 'string' ? kzWeekStart(sp.week) : thisWeek;
        const current = plans.find((p) => String(p.week_start) === week);
        return (
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <Card as="section" aria-labelledby="plan-form">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="plan-form" className="text-lg">План на неделю с {formatDayKey(week)}</h2>
                <div className="flex gap-2"><Link className="btn btn-ghost btn-sm" href={`${path}?tab=plan&week=${addDays(week, -7)}`}>← Пред.</Link><Link className="btn btn-ghost btn-sm" href={`${path}?tab=plan&week=${addDays(week, 7)}`}>След. →</Link></div>
              </div>
              {current ? <p className="mt-1 text-sm text-muted">{current.status === 'published' ? `Опубликован ${formatDateTime(current.published_at)}` : 'Черновик — участники его не видят'}</p> : null}
              <ActionForm key={week} action={savePlanAction.bind(null, podId)} className="mt-4 grid gap-4">
                <input type="hidden" name="weekStart" value={week} />
                <TextField label="Название" name="title" required maxLength={160} defaultValue={current?.title ?? `План недели ${formatDayKey(week)}`} />
                <TextArea label="Что делаем на этой неделе" name="body" rows={10} maxLength={8000} defaultValue={current?.body ?? ''} hint="Цели, темы встреч, что повторить. Задания выдаются отдельно во вкладке «Задания»." />
                <div className="flex flex-wrap gap-2">
                  <SubmitButton name="intent" value="draft" className="btn btn-secondary">Сохранить черновик</SubmitButton>
                  <SubmitButton name="intent" value="publish">Опубликовать</SubmitButton>
                </div>
              </ActionForm>
            </Card>
            <Card as="section" aria-labelledby="plan-list">
              <h2 id="plan-list" className="text-lg">История планов</h2>
              {plans.length ? <ul className="mt-3 divide-y divide-line">{plans.map((p) => (
                <li key={p.id}><Link href={`${path}?tab=plan&week=${p.week_start}`} className="flex items-center justify-between gap-2 py-2.5 text-sm hover:text-forest"><span>{formatDayKey(String(p.week_start))} · {p.title}</span><Badge tone={p.status === 'published' ? 'success' : 'neutral'}>{p.status === 'published' ? 'Опубликован' : 'Черновик'}</Badge></Link></li>
              ))}</ul> : <p className="mt-2 text-sm text-muted">Планов пока нет.</p>}
            </Card>
          </div>
        );
      })() : null}

      {tab === 'assignments' ? await (async () => {
        const list = await podAssignments(db, actor, podId);
        const due = toKzLocalInput(fromNow(3 * 86400_000)).slice(0, 11) + '23:59';
        return (
          <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
            <Card as="section" aria-labelledby="issue">
              <h2 id="issue" className="text-lg">Выдать задание</h2>
              <Notice>Задание получат только текущие участники Pod. Кто присоединится позже — не получит его.</Notice>
              <ActionForm action={issueAssignmentAction.bind(null, podId)} resetOnSuccess className="mt-4 grid gap-4">
                <TextField label="Название" name="title" required maxLength={160} />
                <TextArea label="Описание" name="description" rows={5} maxLength={8000} />
                <TextField label="Срок сдачи (Астана)" name="dueLocal" type="datetime-local" required defaultValue={due} />
                <MaterialFields />
                <SubmitButton pendingLabel="Выдаём…">Выдать задание</SubmitButton>
              </ActionForm>
            </Card>
            <Card as="section" aria-labelledby="asg-list" className="!p-0 overflow-hidden">
              <h2 id="asg-list" className="px-5 pt-5 text-lg">Задания Pod</h2>
              {list.length ? (
                <table className="table mt-2">
                  <thead><tr><th scope="col">Задание</th><th scope="col">Срок</th><th scope="col" className="text-right">Сдано</th><th scope="col"><span className="sr-only">Действия</span></th></tr></thead>
                  <tbody>{list.map((a) => (
                    <tr key={a.id}>
                      <td><Link className="font-semibold hover:text-forest" href={`${path}/assignments/${a.id}`}>{a.title}</Link>{a.status === 'closed' ? <Badge tone="neutral" className="ml-2">Закрыто</Badge> : null}</td>
                      <td className="tabular whitespace-nowrap text-sm">{formatDateTime(a.due_at)}</td>
                      <td className="tabular text-right">{a.submitted}/{a.recipients}{a.late ? <span className="block text-xs text-warning">поздно: {a.late}</span> : null}</td>
                      <td className="text-right">{a.status === 'open' ? <ActionForm action={closeAssignmentAction.bind(null, a.id, path)}><ConfirmSubmit className="btn btn-ghost btn-sm" confirmLabel="Закрыть приём">Закрыть</ConfirmSubmit></ActionForm> : null}</td>
                    </tr>
                  ))}</tbody>
                </table>
              ) : <p className="px-5 pb-5 text-sm text-muted">Заданий пока нет.</p>}
            </Card>
          </div>
        );
      })() : null}

      {tab === 'meetings' ? await (async () => {
        const meetings = await podMeetings(db, actor, podId);
        const now = fromNow(0).getTime();
        return (
          <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
            <Card as="section" aria-labelledby="new-meeting">
              <h2 id="new-meeting" className="text-lg">Новая встреча</h2>
              <ActionForm action={createMeetingAction.bind(null, podId)} resetOnSuccess className="mt-4 grid gap-4">
                <TextField label="Название" name="title" required maxLength={160} defaultValue={`Встреча ${pod.name}`} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField label="Начало (Астана)" name="startLocal" type="datetime-local" required />
                  <TextField label="Длительность, мин" name="durationMin" type="number" min={15} max={480} defaultValue={60} required />
                </div>
                <TextField label="Ссылка на встречу" name="meetingUrl" type="url" placeholder="https://meet.google.com/…" hint="Вставьте реальную ссылку Google Meet / Zoom / Teams. Можно добавить позже." />
                <label className="field">Формат<select name="meetingFormat" className="input"><option value="online">Онлайн</option><option value="offline">Офлайн</option></select></label>
                <TextField label="Место офлайн-встречи" name="location" maxLength={300}/>
                <TextArea label="Описание" name="description" rows={3} maxLength={4000} />
                <SubmitButton pendingLabel="Создаём…">Создать встречу</SubmitButton>
              </ActionForm>
            </Card>
            <Card as="section" aria-labelledby="m-list">
              <h2 id="m-list" className="text-lg">Встречи</h2>
              {meetings.length ? <ul className="mt-3 divide-y divide-line">{meetings.map((m) => (
                <li key={m.id}><Link href={`${path}/meetings/${m.id}`} className="flex flex-wrap items-center gap-2 py-3 hover:text-forest">
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{m.title}</span><span className="tabular text-xs text-subtle">{formatDateTime(m.starts_at)}</span></span>
                  {m.status === 'cancelled' ? <Badge tone="danger">Отменена</Badge> : new Date(m.starts_at).getTime() > now ? (m.meeting_url ? <Badge tone="info">Запланирована</Badge> : <Badge tone="warning">Нет ссылки</Badge>) : <Badge tone={m.marked ? 'success' : 'warning'}>{m.marked ? `Отмечено: ${m.marked}` : 'Отметьте посещаемость'}</Badge>}
                </Link></li>
              ))}</ul> : <EmptyState className="mt-3 !py-8" title="Встреч пока нет" />}
            </Card>
          </div>
        );
      })() : null}

      {tab === 'lessons' ? await (async () => {
        const [events, lessons] = await Promise.all([
          db.query(`select id, title, starts_at from events where pod_id=$1 and starts_at < now() order by starts_at desc limit 20`, [podId]),
          db.query(`select id, title, published_at from lessons where pod_id=$1 order by published_at desc limit 30`, [podId]),
        ]);
        return (
          <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
            <Card as="section" aria-labelledby="new-lesson">
              <h2 id="new-lesson" className="text-lg">Опубликовать запись или урок для Pod</h2>
              <ActionForm action={lessonAction} className="mt-4 grid gap-4">
                <input type="hidden" name="audience" value="pod" /><input type="hidden" name="podId" value={podId} /><input type="hidden" name="exam" value={pod.exam} />
                <TextField label="Название" name="title" required maxLength={160} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="field"><label className="label" htmlFor="lkind">Тип</label><select id="lkind" name="kind" className="input"><option value="recording">Запись встречи</option><option value="lesson">Урок</option></select></div>
                  <div className="field"><label className="label" htmlFor="levent">Встреча</label><select id="levent" name="eventId" className="input"><option value="">Без привязки</option>{events.map((e) => <option key={e.id} value={e.id}>{formatDate(e.starts_at)} · {e.title}</option>)}</select></div>
                </div>
                <TextField label="Ссылка на видео" name="videoUrl" type="url" required placeholder="YouTube, Vimeo, Loom или Google Drive" />
                <div className="grid gap-4 sm:grid-cols-3"><TextField label="Раздел" name="section" maxLength={80} /><TextField label="Тема" name="topic" maxLength={80} /><TextField label="Минут" name="durationMin" type="number" min={1} max={600} /></div>
                <TextArea label="Описание" name="description" rows={3} maxLength={4000} />
                <MaterialFields rows={2} />
                <SubmitButton pendingLabel="Публикуем…">Опубликовать</SubmitButton>
              </ActionForm>
            </Card>
            <Card as="section" aria-labelledby="l-list"><h2 id="l-list" className="text-lg">Опубликовано для Pod</h2>
              {lessons.length ? <ul className="mt-3 divide-y divide-line">{lessons.map((l) => <li key={l.id}><Link className="block py-2.5 text-sm hover:text-forest" href={`/app/lessons/${l.id}`}>{l.title} <span className="text-subtle">· {formatDate(l.published_at)}</span></Link></li>)}</ul> : <p className="mt-2 text-sm text-muted">Пока ничего.</p>}
            </Card>
          </div>
        );
      })() : null}

      {tab === 'report' ? await (async () => {
        const cycle = await currentCycle(db);
        const [cur, history] = await Promise.all([cycle ? reportFor(db, actor, cycle.id, podId) : Promise.resolve(null), reportHistory(db, actor, podId)]);
        const r = cur?.report;
        return (
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <Card as="section" aria-labelledby="rep">
              <h2 id="rep" className="text-lg">Недельный отчёт</h2>
              {cycle ? (
                <>
                  <p className="mt-1 text-sm text-muted">Сбор с {formatDayKey(String(cycle.starts_on))}: окно 7 дней, срок — {formatDateTime(cycle.due_at)} (Астана). Отчёт после срока помечается «Поздно», но принимается.</p>
                  {r ? <p className="mt-2 text-sm"><Badge tone={r.is_late ? 'warning' : 'success'}>{r.is_late ? 'Сдан поздно' : 'Сдан вовремя'}</Badge> <span className="text-subtle">версия {r.version}, {formatDateTime(r.submitted_at)} · {r.author_name}</span></p> : null}
                  <ActionForm action={reportAction.bind(null, cycle.id, podId)} className="mt-4 grid gap-4">
                    <TextArea label="Что сделано за неделю" name="done" rows={4} required defaultValue={r?.done ?? ''} maxLength={4000} />
                    <TextArea label="Встречи" name="meetings" rows={3} defaultValue={r?.meetings ?? ''} maxLength={4000} />
                    <TextArea label="Посещаемость: комментарии" name="attendanceNotes" rows={3} defaultValue={r?.attendance_notes ?? ''} maxLength={4000} />
                    <TextArea label="Проблемы" name="problems" rows={3} defaultValue={r?.problems ?? ''} maxLength={4000} />
                    <TextArea label="Нужна помощь от Operations" name="helpNeeded" rows={3} defaultValue={r?.help_needed ?? ''} maxLength={4000} />
                    <SubmitButton pendingLabel="Сохраняем…">{r ? 'Сохранить новую версию' : 'Отправить отчёт'}</SubmitButton>
                  </ActionForm>
                </>
              ) : <p className="mt-2 text-sm text-muted">Сейчас нет открытого сбора отчётов. Operations откроет его заранее.</p>}
            </Card>
            <Card as="section" aria-labelledby="rep-hist">
              <h2 id="rep-hist" className="text-lg">История</h2>
              <ul className="mt-3 divide-y divide-line">{history.map((h) => (
                <li key={String(h.starts_on)} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <span>Неделя с {formatDayKey(String(h.starts_on))}</span>
                  {h.id ? <Badge tone={h.is_late ? 'warning' : 'success'}>{h.is_late ? 'Поздно' : 'Вовремя'} · v{h.version}</Badge> : <Badge tone="danger">Не сдан</Badge>}
                </li>
              ))}</ul>
              {cur?.versions.length ? <><h3 className="mt-4 text-sm font-semibold text-subtle">Версии текущего отчёта</h3><ul className="mt-2 grid gap-1 text-sm">{cur.versions.map((v) => <li key={v.version} className="tabular">v{v.version} · {formatDateTime(v.saved_at)} · {v.display_name}{v.is_late ? ' · поздно' : ''}</li>)}</ul></> : null}
            </Card>
          </div>
        );
      })() : null}

      {tab === 'help' ? await (async () => {
        const help = await podHelpRequests(db, actor, podId);
        return help.length ? (
          <ul className="card divide-y divide-line">{help.map((h) => (
            <li key={h.id}><Link href={`/app/help/requests/${h.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-mist-soft/40">
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{h.author}{h.assignment_title ? ` · ${h.assignment_title}` : ''}</span><span className="line-clamp-1 text-sm text-muted">{h.description}</span><span className="text-xs text-subtle">{formatDateTime(h.created_at)}</span></span>
              <Badge tone={h.status === 'open' ? 'warning' : 'success'}>{h.status === 'open' ? 'Ждёт ответа' : 'Закрыт'}</Badge>
            </Link></li>
          ))}</ul>
        ) : <EmptyState title="Запросов помощи нет" />;
      })() : null}

      {tab==='announcements'?<Card><h2 className="text-lg">Объявление для группы</h2><ActionForm action={announcementAction} className="mt-4 grid gap-3"><input type="hidden" name="audience" value="pod"/><input type="hidden" name="podId" value={podId}/><TextField label="Заголовок" name="title" required maxLength={160}/><TextArea label="Текст" name="body" rows={4} required maxLength={4000}/><SubmitButton>Опубликовать</SubmitButton></ActionForm></Card>:null}
      {tab === 'rating' ? await (async () => {
        const rows = await podPoints(db, actor, podId);
        return (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-lg">Рейтинг Pod</h2><p className="text-sm text-muted">Баллы за работу в группе.</p></div>
            </div>
            <ActionForm action={awardPodPointsAction.bind(null,podId)} className="mt-4 grid gap-3">
              <input type="hidden" name="requestId" value={randomUUID()} />
              <label className="field">Участник<select className="input" name="userId" required>{rows.map(r => <option key={r.user_id} value={r.user_id}>{r.display_name}</option>)}</select></label>
              <label className="field">Баллы<input className="input" type="number" name="points" min={1} max={1000} required /></label>
              <label className="field">Причина<input className="input" name="reason" required maxLength={400} /></label>
              <SubmitButton disabled={!rows.length}>Начислить баллы</SubmitButton>
            </ActionForm>
            {rows.length ? <ol className="mt-4 divide-y divide-line">{rows.map((r, i) => <li key={r.user_id} className="flex items-center gap-3 py-2.5 text-sm"><span className="tabular w-6 font-display font-extrabold text-forest">{i + 1}</span><span className="flex-1">{r.display_name}</span><span className="tabular font-semibold">{r.points}</span></li>)}</ol> : <p className="mt-3 text-sm text-muted">Участников пока нет.</p>}
          </Card>
        );
      })() : null}
    </>
  );
}
