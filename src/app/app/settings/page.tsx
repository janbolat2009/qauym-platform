import type { Metadata } from 'next';
import { pageCtx } from '@/server/page';
import { settingsAction, logoutAction } from '@/app/actions/auth';
import { EXAMS, ORG_ROLE_LABELS } from '@/server/authz';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Avatar, Badge, Card, Checkbox, PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Настройки' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const { actor, db } = await pageCtx();
  const [p] = await db.query(`select display_name, avatar_url, exam_tracks, goal, notify_inapp, notify_reminders, discord_id from profiles where id=$1`, [actor.id]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Настройки профиля" />
      <Card className="mb-5 flex items-center gap-4">
        <Avatar name={p.display_name} url={p.avatar_url} size={56} />
        <div className="min-w-0">
          <p className="font-semibold">{p.display_name}</p>
          <p className="text-sm text-muted">{actor.isDemo ? 'Демонстрационный профиль' : p.discord_id ? 'Вход через Discord' : 'Профиль'}</p>
          {actor.orgRoles.length ? <div className="mt-1.5 flex flex-wrap gap-1.5">{actor.orgRoles.map((r) => <Badge key={r} tone="dark">{ORG_ROLE_LABELS[r]}</Badge>)}</div> : null}
        </div>
      </Card>
      <Card>
        <ActionForm action={settingsAction} className="grid gap-6">
          <div className="field">
            <label className="label" htmlFor="st-name">Имя</label>
            <input id="st-name" name="displayName" className="input" defaultValue={p.display_name} required minLength={2} maxLength={80} />
          </div>
          <fieldset>
            <legend className="label mb-2">Направления подготовки</legend>
            <div className="grid grid-cols-2 gap-2">
              {EXAMS.map((e) => (
                <label key={e} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line-strong bg-surface px-4 font-semibold has-[:checked]:border-forest has-[:checked]:bg-mist-soft has-[:checked]:text-forest">
                  <input type="checkbox" name="examTracks" value={e} defaultChecked={(p.exam_tracks as string[]).includes(e)} className="size-5 accent-forest" /> {e}
                </label>
              ))}
            </div>
            <p className="hint mt-2">Перевод между Pod делает команда Operations — смена направления здесь не меняет ваш Pod.</p>
          </fieldset>
          <div className="field">
            <label className="label" htmlFor="st-goal">Цель</label>
            <textarea id="st-goal" name="goal" className="input !min-h-20" maxLength={300} defaultValue={p.goal ?? ''} />
          </div>
          <fieldset className="grid gap-1">
            <legend className="label mb-1">Уведомления</legend>
            <Checkbox name="notifyInapp" label="Уведомления в кабинете" defaultChecked={p.notify_inapp} />
            <Checkbox name="notifyReminders" label="Напоминания о дедлайнах и встречах" defaultChecked={p.notify_reminders} />
          </fieldset>
          <SubmitButton pendingLabel="Сохраняем…">Сохранить</SubmitButton>
        </ActionForm>
      </Card>
      <form action={logoutAction} className="mt-6"><button className="btn btn-danger">Выйти из аккаунта</button></form>
    </div>
  );
}
