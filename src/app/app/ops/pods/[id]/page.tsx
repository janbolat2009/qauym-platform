import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Search } from 'lucide-react';
import { staffCtx, isUuid } from '@/server/page';
import { isOps, canInspectPods } from '@/server/authz';
import { podHistory, podRoster, podsForActor, searchPeople, podOperationalAnalytics } from '@/server/domain/pods';
import {
  addMemberAction, archivePodAction, assignMentorAction, endMentorAction, removeMemberAction, transferAction,
} from '@/app/actions/staff';
import { OpsTabs } from '@/components/ops-tabs';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Dialog } from '@/components/client';
import { Avatar, Badge, Card, ExamBadge, PageHeader, SelectField, TextField } from '@/components/ui';
import { Notice } from '@/components/staff-ui';
import { formatDate } from '@/lib/time';

export const metadata: Metadata = { title: 'Pod · Operations' };
export const dynamic = 'force-dynamic';

export default async function OpsPod({ params, searchParams }: PageProps<'/app/ops/pods/[id]'>) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const term = typeof sp.q === 'string' ? sp.q : '';
  const { actor, db } = await staffCtx(canInspectPods);
  const admin = isOps(actor);
  const [pod] = await podsForActor(db, actor, { all: true, podId: id });
  if (!pod) notFound();
  const [roster, history, people, allPods, analytics] = await Promise.all([
    podRoster(db, id), podHistory(db, actor, id), searchPeople(db, term, 60), podsForActor(db, actor, { all: true }), podOperationalAnalytics(db, actor, id),
  ]);
  const inPod = new Set(roster.map((r) => r.user_id));
  const candidates = people.filter((p) => !inPod.has(p.id));
  const targets = allPods.filter((p) => !p.archived && p.id !== id && p.exam === pod.exam);
  const otherTargets = allPods.filter((p) => !p.archived && p.id !== id && p.exam !== pod.exam);
  const personOptions = (list: typeof people) => [{ value: '', label: '— выберите —' }, ...list.map((p) => ({ value: p.id, label: p.display_name }))];

  return (
    <>
      <PageHeader eyebrow={<ExamBadge exam={pod.exam} />} title={pod.name} back={{ href: '/app/ops/pods', label: 'Все Pod' }}
        description={pod.archived ? 'Pod в архиве. История сохранена, изменения недоступны.' : pod.description ?? undefined}
        actions={!pod.archived && admin ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/app/mentor/${id}`} className="btn btn-secondary">Кабинет Pod</Link>
            <Dialog trigger="Архивировать" triggerClassName="btn btn-ghost" title={`Архивировать ${pod.name}?`} description="Участники и ментор будут выведены, чат и рейтинг Pod закрыты. Задания, отчёты и история останутся.">
              <ActionForm action={archivePodAction.bind(null, id)} className="grid gap-4">
                <TextField label="Причина" name="reason" required maxLength={500} />
                <ConfirmSubmit confirmLabel="Да, архивировать">Архивировать Pod</ConfirmSubmit>
              </ActionForm>
            </Dialog>
          </div>
        ) : pod.archived ? <Badge tone="neutral">Архив</Badge> : null} />
      <OpsTabs limited={!admin} />

      <Card as="section" aria-labelledby="analytics" className="mb-5 !p-0 overflow-hidden">
        <div className="p-5"><h2 id="analytics" className="text-lg">Анализ участников</h2><p className="text-sm text-muted">Задания и посещаемость этого Pod, точность практики по экзамену {pod.exam}.</p></div>
        <div className="overflow-x-auto"><table className="table">
          <thead><tr><th>Участник</th><th>Сдано</th><th>Просрочено</th><th>Посетил / пропустил</th><th>Точность</th><th>Помощь</th></tr></thead>
          <tbody>{analytics.map(row=><tr key={row.user_id}>
            <td className="font-medium">{row.display_name}</td><td>{row.submitted}/{row.assigned}</td><td>{row.overdue ? <Badge tone="danger">{row.overdue}</Badge> : '0'}</td><td>{row.present} / {row.absent}</td><td>{row.answers ? `${Math.round(row.correct/row.answers*100)}% (${row.correct}/${row.answers})` : '—'}</td><td>{row.help_open}</td>
          </tr>)}</tbody>
        </table></div>
        {!analytics.length && <p className="p-5 text-sm text-muted">Пока нет участников.</p>}
      </Card>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card as="section" aria-labelledby="roster" className="!p-0 overflow-hidden">
          <h2 id="roster" className="px-5 pt-5 text-lg">Состав ({roster.length})</h2>
          {roster.length ? (
            <ul className="mt-2 divide-y divide-line">
              {roster.map((m) => (
                <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <span className="flex items-center gap-2"><Avatar name={m.display_name} url={m.avatar_url} size={30} /><span><span className="font-medium">{m.display_name}</span><span className="block text-xs text-subtle">с {formatDate(m.joined_at)}</span></span></span>
                  {!pod.archived ? (
                    <span className="flex flex-wrap gap-2">
                      <Dialog trigger="Перевести" triggerClassName="btn btn-secondary btn-sm" title={`Перевести: ${m.display_name}`} description="Участник получит доступ к новому Pod сразу. Сданные работы и история в этом Pod сохранятся.">
                        <ActionForm action={transferAction.bind(null, id)} closeOnSuccess className="grid gap-4">
                          <input type="hidden" name="userId" value={m.user_id} />
                          <SelectField label="В какой Pod" name="toPodId" required options={[...targets, ...otherTargets].map((p) => ({ value: p.id, label: p.name }))} />
                          <TextField label="Причина" name="reason" required maxLength={300} />
                          <SubmitButton>Перевести</SubmitButton>
                        </ActionForm>
                      </Dialog>
                      <ActionForm action={removeMemberAction.bind(null, id, m.user_id)}>
                        <input type="hidden" name="reason" value="Исключён Operations" />
                        <ConfirmSubmit className="btn btn-ghost btn-sm" confirmLabel="Вывести">Вывести</ConfirmSubmit>
                      </ActionForm>
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : <p className="px-5 pb-5 pt-2 text-sm text-muted">В Pod пока нет участников.</p>}
        </Card>

        {!pod.archived ? (
          <div className="grid content-start gap-5">
            <Card as="section" aria-labelledby="mentor">
              <h2 id="mentor" className="text-lg">Ментор</h2>
              {pod.mentor ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="flex items-center gap-2"><Avatar name={pod.mentor.name} url={pod.mentor.avatarUrl} size={32} />{pod.mentor.name}</span>
                  {admin && <ActionForm action={endMentorAction.bind(null, id)}><input type="hidden" name="reason" value="Снят Operations" /><ConfirmSubmit className="btn btn-ghost btn-sm" confirmLabel="Снять">Снять</ConfirmSubmit></ActionForm>}
                </div>
              ) : <Notice tone="warning">У Pod нет ментора — встречи и отчёты некому вести.</Notice>}
              {admin && <ActionForm action={assignMentorAction.bind(null, id)} className="mt-4 grid gap-3">
                <SelectField label={pod.mentor ? 'Заменить ментора' : 'Назначить ментора'} name="mentorId" required options={personOptions(people)} />
                <TextField label="Комментарий" name="reason" maxLength={300} />
                <SubmitButton className="btn btn-secondary">{pod.mentor ? 'Заменить' : 'Назначить'}</SubmitButton>
              </ActionForm>}
            </Card>
            <Card as="section" aria-labelledby="add">
              <h2 id="add" className="text-lg">Добавить участника</h2>
              <form method="get" className="mt-3 flex gap-2" role="search">
                <label className="sr-only" htmlFor="q">Поиск по имени</label>
                <input id="q" name="q" defaultValue={term} placeholder="Поиск по имени" className="input flex-1" />
                <button className="btn btn-secondary" type="submit" aria-label="Найти"><Search className="size-4" aria-hidden /></button>
              </form>
              <ActionForm action={addMemberAction.bind(null, id)} className="mt-3 grid gap-3">
                <SelectField label="Человек" name="userId" required options={personOptions(candidates)} hint={candidates.length ? `Найдено: ${candidates.length}` : 'Никого не найдено — уточните поиск'} />
                <TextField label="Причина" name="reason" maxLength={300} placeholder="Например: распределение после набора" />
                <SubmitButton className="btn btn-secondary">Добавить</SubmitButton>
              </ActionForm>
            </Card>
          </div>
        ) : null}
      </div>

      <Card as="section" aria-labelledby="hist" className="mt-6 !p-0 overflow-hidden">
        <h2 id="hist" className="px-5 pt-5 text-lg">История состава</h2>
        <div className="overflow-x-auto">
          <table className="table mt-2">
            <thead><tr><th scope="col">Кто</th><th scope="col">Роль</th><th scope="col">С</th><th scope="col">По</th><th scope="col">Причина</th></tr></thead>
            <tbody>{history.map((h, i) => (
              <tr key={i}>
                <td>{h.display_name}</td>
                <td>{h.kind === 'mentor' ? 'Ментор' : 'Участник'}</td>
                <td className="tabular whitespace-nowrap text-sm">{formatDate(h.started_at)}</td>
                <td className="tabular whitespace-nowrap text-sm">{h.ended_at ? formatDate(h.ended_at) : <Badge tone="success">сейчас</Badge>}</td>
                <td className="text-sm text-muted">{[h.reason, h.end_reason].filter(Boolean).join(' → ') || '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
