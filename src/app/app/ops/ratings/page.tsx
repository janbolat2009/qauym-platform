import type { Metadata } from 'next';
import { staffCtx } from '@/server/page';
import { can } from '@/server/authz';
import { activeSeason, latestPublication, standings } from '@/server/domain/duels';
import { podsForActor } from '@/server/domain/pods';
import { publishLeaderboardAction, resetRatingsAction } from '@/app/actions/staff';
import { OpsTabs } from '@/components/ops-tabs';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Avatar, Card, PageHeader, SelectField, TextField } from '@/components/ui';
import { Notice } from '@/components/staff-ui';
import { formatDate, formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Рейтинги · Operations' };
export const dynamic = 'force-dynamic';

export default async function OpsRatings() {
  const { actor, db } = await staffCtx((a) => can(a, 'ops.ratings.manage'));
  const [season, publication, pods] = await Promise.all([activeSeason(db, 'global'), latestPublication(db, 'global'), podsForActor(db, actor, { all: true })]);
  const live = season ? await standings(db, season.id, 20) : [];
  const active = pods.filter((p) => !p.archived);
  const seasons = await db.query(
    `select s.*, p.exam, p.number, (select count(*)::int from rating_ledger l where l.season_id=s.id) as entries from rating_seasons s
       left join pods p on p.id=s.pod_id order by s.started_at desc limit 30`);
  return (
    <>
      <PageHeader title="Рейтинги" description="Публикация общей таблицы и сброс сезонов. Сброс не удаляет матчи и начисления — открывается новый сезон." back={{ href: '/app/ops', label: 'Operations' }} />
      <OpsTabs />
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Card as="section" aria-labelledby="live" className="!p-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
            <h2 id="live" className="text-lg">Общий рейтинг · {season?.title ?? 'нет сезона'}</h2>
            <ActionForm action={publishLeaderboardAction.bind(null, 'global', null, '/app/ops/ratings')}><SubmitButton className="btn btn-primary btn-sm">Опубликовать таблицу</SubmitButton></ActionForm>
          </div>
          <p className="px-5 text-sm text-muted">{publication ? `Последняя публикация: ${formatDateTime(publication.published_at)}${publication.publisher ? `, ${publication.publisher}` : ''}` : 'Таблица ещё не публиковалась — участники видят только живой рейтинг.'}</p>
          {live.length ? (
            <ol className="mt-3 divide-y divide-line">
              {live.map((r, i) => (
                <li key={r.user_id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="tabular w-6 text-right font-semibold text-subtle">{i + 1}</span>
                  <Avatar name={r.display_name} url={r.avatar_url} size={28} />
                  <span className="flex-1 truncate">{r.display_name}</span>
                  <span className="tabular text-xs text-subtle">{r.wins}/{r.draws}/{r.losses}</span>
                  <span className="tabular w-12 text-right font-display font-extrabold">{r.points}</span>
                </li>
              ))}
            </ol>
          ) : <p className="px-5 py-4 text-sm text-muted">В этом сезоне ещё не было матчей.</p>}
        </Card>
        <div className="grid content-start gap-5">
          <Card as="section" aria-labelledby="reset" className="border-danger/30">
            <h2 id="reset" className="text-lg">Начать новый сезон</h2>
            <Notice tone="warning">Очки текущего сезона перестанут считаться в таблице. История матчей и начислений сохранится.</Notice>
            <ActionForm action={resetRatingsAction} className="mt-3 grid gap-3">
              <SelectField label="Что сбросить" name="scope" options={[{ value: 'global', label: 'Общий рейтинг' }, { value: 'all_pods', label: 'Рейтинги всех Pod' }, { value: 'pod', label: 'Рейтинг одного Pod' }]} />
              <SelectField label="Pod (если выбран один Pod)" name="podId" options={[{ value: '', label: '—' }, ...active.map((p) => ({ value: p.id, label: p.name }))]} />
              <TextField label="Введите СБРОС" name="confirm" required autoComplete="off" />
              <ConfirmSubmit confirmLabel="Начать новый сезон">Сбросить</ConfirmSubmit>
            </ActionForm>
          </Card>
          <Card as="section" aria-labelledby="seasons" className="!p-0 overflow-hidden">
            <h2 id="seasons" className="px-5 pt-5 text-lg">Сезоны</h2>
            <ul className="mt-2 divide-y divide-line text-sm">
              {seasons.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 px-5 py-2">
                  <span>{s.scope === 'global' ? 'Общий' : `${s.exam} Pod ${s.number}`} · {s.title}</span>
                  <span className="tabular text-xs text-subtle">{formatDate(s.started_at)}{s.ended_at ? ` — ${formatDate(s.ended_at)}` : ' — сейчас'} · {s.entries}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
