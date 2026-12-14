import Link from 'next/link';
import type { Metadata } from 'next';
import { Swords } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { DUEL, duelLobby, duelSections } from '@/server/domain/duels';
import { cancelDuelAction, inviteDuelAction, respondDuelAction } from '@/app/actions/study';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { formatDateTime, relativeFromNow } from '@/lib/time';

export const metadata: Metadata = { title: 'Дуэли' };
export const dynamic = 'force-dynamic';

export default async function DuelsPage() {
  const { actor, db } = await pageCtx();
  const [lobby, sections, people] = await Promise.all([
    db.tx((q) => duelLobby(q, actor)),
    duelSections(db),
    db.query(
      `select p.id, p.display_name,
              exists (select 1 from pod_memberships a join pod_memberships b on a.pod_id=b.pod_id
                       where a.user_id=p.id and b.user_id=$1 and a.left_at is null and b.left_at is null) as podmate
         from profiles p where p.onboarded_at is not null and p.id <> $1 and p.is_demo = $2
          and exists (select 1 from pod_memberships a join pod_memberships b on a.pod_id=b.pod_id join pods pod on pod.id=a.pod_id where a.user_id=p.id and b.user_id=$1 and a.left_at is null and b.left_at is null and pod.archived_at is null)
        order by podmate desc, p.display_name limit 300`, [actor.id, actor.isDemo]),
  ]);
  const ordered = [...sections].sort((a, b) => Number(!actor.examTracks.includes(a.exam as never)) - Number(!actor.examTracks.includes(b.exam as never)));

  return (
    <>
      <PageHeader title="Дуэли" description={`${DUEL.questions} вопроса, по ${DUEL.answerSeconds} секунд на каждый. Вызовы только внутри Study Pod. Побеждает тот, у кого больше верных ответов, при равенстве — кто быстрее.`} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="challenge">
            <h2 id="challenge" className="flex items-center gap-2 text-lg"><Swords className="size-5 text-forest" aria-hidden /> Вызвать на дуэль</h2>
            {ordered.length ? (
              <ActionForm action={inviteDuelAction} resetOnSuccess className="mt-4 grid gap-4">
                <div className="field">
                  <label className="label" htmlFor="opp">Соперник</label>
                  <select id="opp" name="opponentId" required className="input" defaultValue="">
                    <option value="" disabled>Выберите участника</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.display_name}{p.podmate ? ' · ваш Pod' : ''}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="topic">Тема</label>
                  <select id="topic" name="topic" required className="input">
                    {ordered.map((s) => <option key={`${s.exam}|${s.section}`} value={`${s.exam}|${s.section}`}>{s.exam} · {s.section}</option>)}
                  </select>
                </div>
                <SubmitButton pendingLabel="Отправляем…">Отправить вызов</SubmitButton>
                <p className="text-xs text-subtle">Приглашение действует {DUEL.invitationMinutes} минут. После принятия на матч есть {DUEL.matchMinutes} минут.</p>
              </ActionForm>
            ) : <p className="mt-2 text-sm text-muted">Банк вопросов для дуэлей пока пуст.</p>}
          </Card>

          <Card as="section" aria-labelledby="incoming">
            <h2 id="incoming" className="text-lg">Входящие вызовы</h2>
            {lobby.incoming.length ? (
              <ul className="mt-3 grid gap-3">
                {lobby.incoming.map((i) => (
                  <li key={i.id} className="rounded-2xl border border-line p-3">
                    <p className="text-sm"><strong>{i.challenger_name}</strong> · {i.exam} · {i.section}</p>
                    <p className="text-xs text-subtle">Истекает {relativeFromNow(i.expires_at)}</p>
                    <div className="mt-2 flex gap-2">
                      <ActionForm action={respondDuelAction.bind(null, i.id, true)}><SubmitButton className="btn btn-primary btn-sm" pendingLabel="Открываем…">Принять</SubmitButton></ActionForm>
                      <ActionForm action={respondDuelAction.bind(null, i.id, false)}><SubmitButton className="btn btn-secondary btn-sm">Отклонить</SubmitButton></ActionForm>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">Новых вызовов нет.</p>}
            {lobby.outgoing.length ? (
              <>
                <h3 className="mt-5 text-sm font-semibold text-subtle">Ваши отправленные</h3>
                <ul className="mt-2 grid gap-2">
                  {lobby.outgoing.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span>{o.opponent_name} · {o.exam} · {o.section} <span className="text-xs text-subtle">({relativeFromNow(o.expires_at)})</span></span>
                      <ActionForm action={cancelDuelAction.bind(null, o.id)}><SubmitButton className="btn btn-ghost btn-sm">Отменить</SubmitButton></ActionForm>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </Card>
        </div>

        <div className="grid content-start gap-5">
          {lobby.active.length ? (
            <Card as="section" aria-labelledby="active" className="border-forest/30 bg-mist-soft/40">
              <h2 id="active" className="text-lg">Идут сейчас</h2>
              <ul className="mt-3 grid gap-2">
                {lobby.active.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm">против <strong>{m.opponent}</strong> · {m.exam} · {m.section}</span>
                    <Link href={`/app/duels/${m.id}`} className="btn btn-primary btn-sm">Продолжить</Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <Card as="section" aria-labelledby="history">
            <div className="flex items-center justify-between gap-3">
              <h2 id="history" className="text-lg">История</h2>
              <Link href="/app/leaderboard" className="text-sm font-semibold text-forest hover:underline">Рейтинг Pod</Link>
            </div>
            {lobby.history.length ? (
              <ul className="mt-3 divide-y divide-line">
                {lobby.history.map((h) => {
                  const me = h.player1_id === actor.id ? 'player1' : 'player2';
                  const outcome = h.result === 'draw' ? 'draw' : h.result === me ? 'win' : 'loss';
                  return (
                    <li key={h.id}>
                      <Link href={`/app/duels/${h.id}`} className="flex items-center gap-3 py-3 hover:text-forest">
                        <Badge tone={outcome === 'win' ? 'success' : outcome === 'draw' ? 'info' : 'neutral'}>{outcome === 'win' ? 'Победа' : outcome === 'draw' ? 'Ничья' : 'Поражение'}</Badge>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{h.opponent}</span><span className="text-xs text-subtle">{h.exam} · {h.section} · {formatDateTime(h.finished_at)}</span></span>
                        <span className="tabular font-display text-lg font-extrabold">{h.my_correct ?? 0}:{h.their_correct ?? 0}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : <EmptyState className="mt-3 !py-8" icon={Swords} title="Вы ещё не играли" text="Вызовите кого-нибудь из своего Pod — это быстрый способ повторить материал." />}
          </Card>
        </div>
      </div>
    </>
  );
}
