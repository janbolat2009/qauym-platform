import type { Metadata } from 'next';
import { pageCtx } from '@/server/page';
import { settingsAction, logoutAction, changeLanguageAction,unlinkAccountAction } from '@/app/actions/auth';
import { googleConfigured,discordConfigured,env } from '@/server/env';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { AvatarUpload } from '@/components/avatar-upload';
import { EXAMS, ORG_ROLE_LABELS } from '@/server/authz';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Avatar, Badge, Card, Checkbox, PageHeader } from '@/components/ui';
import { telegramEnabled } from '@/server/integrations/telegram/config';
import { telegramLinkState } from '@/server/integrations/telegram/link';
import { TelegramLinkForm } from '@/components/telegram-link';
import { confirmTelegramLinkAction, unlinkTelegramAction } from '@/app/actions/telegram';

export const metadata: Metadata = { title: 'Настройки' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const { actor, db } = await pageCtx();
  const [p] = await db.query(`select display_name, avatar_url, exam_tracks, goal, notify_inapp, notify_reminders, discord_id,google_sub,email,notify_meetings,notify_deadlines,notify_assignments,notify_announcements,notify_daily from profiles where id=$1`, [actor.id]);
  const lang=(await cookies()).get('kaum_language')?.value??'ru';
  const telegram = !actor.isDemo && telegramEnabled() ? await telegramLinkState(db, actor) : null;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Настройки профиля" description="Личные данные, язык, аккаунты и уведомления." />
      <Card className="workspace-thumbnail mb-5 flex items-center gap-4">
        <Avatar name={p.display_name} url={p.avatar_url} size={56} />
        <div className="min-w-0">
          <p className="font-semibold">{p.display_name}</p>
          {p.email?<p className="text-sm text-muted">{p.email}</p>:null}
          <p className="text-sm text-muted">{actor.isDemo ? 'Демонстрационный профиль' : p.discord_id ? 'Вход через Discord' : 'Профиль'}</p>
          {actor.orgRoles.length ? <div className="mt-1.5 flex flex-wrap gap-1.5">{actor.orgRoles.map((r) => <Badge key={r} tone="dark">{ORG_ROLE_LABELS[r]}</Badge>)}</div> : null}
        </div>
      </Card>
      <Card className="mb-5"><AvatarUpload/></Card>
      <Card className="mb-5">
        <h2 className="text-lg">Язык / Language / Тіл</h2>
        <form action={changeLanguageAction} className="mt-3 flex gap-2">
          {['ru','en','kz'].map(l=><button key={l} name="lang" value={l} className="chip" aria-pressed={lang===l}>{l.toUpperCase()}</button>)}
        </form>
      </Card>
      <Card className="mb-5">
        <h2 className="text-lg">Подключённые аккаунты</h2>
        {actor.isDemo?<p className="text-muted">Привязка доступна в настоящем профиле.</p>:<>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3"><span className="flex items-center gap-2"><strong>Google</strong><Badge tone={p.google_sub?'success':'neutral'}>{p.google_sub?'Подключён':'Не подключён'}</Badge></span>{p.google_sub&&p.discord_id?<ActionForm action={unlinkAccountAction.bind(null,'google')}><SubmitButton className="btn btn-secondary">Отвязать</SubmitButton></ActionForm>:!p.google_sub&&googleConfigured()?<Link className="btn btn-secondary" href="/api/auth/google/start?link=1">Подключить</Link>:null}</div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3"><span className="flex items-center gap-2"><strong>Discord</strong><Badge tone={p.discord_id?'success':'neutral'}>{p.discord_id?'Подключён':'Не подключён'}</Badge></span>{p.discord_id&&p.google_sub?<ActionForm action={unlinkAccountAction.bind(null,'discord')}><SubmitButton className="btn btn-secondary">Отвязать</SubmitButton></ActionForm>:!p.discord_id&&discordConfigured()?<Link className="btn btn-secondary" href="/api/auth/discord/start?link=1">Подключить</Link>:null}</div>
        </>}
      </Card>
      {telegram && <Card className="mb-5">
        <h2 className="text-lg">Telegram</h2>
        <p className="mt-1 text-sm text-muted">Connect your personal Telegram chat for Study Pod meetings and recording notifications.</p>
        <div className="mt-3">
          {telegram.active ? <ActionForm action={unlinkTelegramAction} className="flex flex-wrap items-center gap-3">
            <span>Connected{telegram.active.telegram_username ? ' · @' + telegram.active.telegram_username : ' · ID ' + telegram.active.telegram_user_id}</span>
            <SubmitButton className="btn btn-secondary">Disconnect</SubmitButton>
          </ActionForm> : <>
            {telegram.pending && <ActionForm action={confirmTelegramLinkAction} className="mb-3 rounded-xl border border-line p-3">
              <input type="hidden" name="id" value={telegram.pending.id}/>
              <p className="mb-2 text-sm">Confirm only if this is your Telegram account: {telegram.pending.pending_username ? '@' + telegram.pending.pending_username + ' · ' : ''}ID {telegram.pending.pending_user_id}.</p>
              <SubmitButton>Confirm connection</SubmitButton>
            </ActionForm>}
            <TelegramLinkForm/>
          </>}
        </div>
      </Card>}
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
            <Checkbox name="notifyMeetings" label="Напоминания о встречах" defaultChecked={p.notify_meetings}/>
            <Checkbox name="notifyDeadlines" label="Напоминания о дедлайнах" defaultChecked={p.notify_deadlines}/>
            <Checkbox name="notifyAssignments" label="Новые задания" defaultChecked={p.notify_assignments}/>
            <Checkbox name="notifyAnnouncements" label="Объявления группы" defaultChecked={p.notify_announcements}/>
            <Checkbox name="notifyDaily" label="Ежедневная практика" defaultChecked={p.notify_daily}/>
          </fieldset>
          <SubmitButton pendingLabel="Сохраняем…">Сохранить</SubmitButton>
        </ActionForm>
      </Card>
      <form action={logoutAction} className="mt-6"><button className="btn btn-danger">Выйти из аккаунта</button></form>
      <div className="mt-5 flex flex-wrap gap-4"><Link className="link" href="/privacy">Конфиденциальность</Link><Link className="link" href="/app/help">Поддержка</Link><a className="link" href="https://www.instagram.com/qauym_kz/">Instagram</a>{env.inviteUrl?<a className="link" href={env.inviteUrl}>Discord</a>:null}</div>
    </div>
  );
}
