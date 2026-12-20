import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AlertCircle, Info } from 'lucide-react';
import { AuthFrame } from '@/components/auth-frame';
import { env } from '@/server/env';
import { devLoginEnabled, getSession } from '@/server/auth/session';
import { authSettings } from '@/server/supabase/server';
import { getDb } from '@/server/db/client';
import { devLoginAction, signInWithDiscordAction, signInWithGoogleAction } from '@/app/actions/auth';
import { SubmitButton } from '@/components/forms';
import { EmailForm } from './email-form';

export const metadata: Metadata = { title: 'Вход' };

const ERRORS: Record<string, string> = {
  denied: 'Вход отменён. Попробуйте ещё раз, когда будете готовы.',
  state: 'Ссылка или сессия входа устарела. Начните вход заново.',
  provider: 'Сервис входа сейчас не ответил. Попробуйте через минуту.',
  server: 'Не удалось завершить вход. Попробуйте ещё раз — если ошибка повторится, напишите команде QAUYM.',
  unavailable: 'Этот способ входа сейчас выключен.',
};

function DiscordIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden fill="currentColor">
      <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.6 0L8.6 3a19.5 19.5 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18a19.7 19.7 0 0 0 6 3l1.3-2a12.7 12.7 0 0 1-2-1l.5-.4a14 14 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.6 19.6 0 0 0 6-3c.5-5.1-.8-9.6-3.6-13.6ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.1-4 1.1-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.4 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1c.9-2.8 3.5-4.9 6.6-4.9Z" />
    </svg>
  );
}

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const sp = await searchParams;
  const error = typeof sp.error === 'string' ? (ERRORS[sp.error] ?? ERRORS.server) : undefined;
  if (!error) {
    const s = await getSession();
    if (s.status === 'ok') redirect('/app');
    if (s.status === 'no_profile') redirect('/auth/complete');
    if (s.status === 'not_member') redirect('/join');
  }
  const methods = await authSettings();
  const any = methods.discord || methods.google || methods.email;
  const dev = devLoginEnabled()
    ? await (await getDb()).query<{ id: string; display_name: string; headline: string | null }>(
      `select id, display_name, headline from profiles order by display_name limit 30`)
    : [];

  return (
    <AuthFrame
      title="Вход в QAUYM"
      lead="Один аккаунт для учёбы, мероприятий и работы в командах. Роли и доступ к департаментам назначает руководство."
    >
      {error ? (
        <p role="alert" className="mb-5 flex items-start gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
        </p>
      ) : null}

      <div className="grid gap-3">
        {methods.discord ? (
          <form action={signInWithDiscordAction}>
            <SubmitButton className="btn btn-lg btn-discord w-full" pendingLabel="Подключаем Discord…"><DiscordIcon /> Войти через Discord</SubmitButton>
          </form>
        ) : null}
        {methods.google ? (
          <form action={signInWithGoogleAction}>
            <SubmitButton className="btn btn-lg btn-secondary w-full" pendingLabel="Подключаем Google…"><GoogleIcon /> Войти через Google</SubmitButton>
          </form>
        ) : null}
        {methods.email ? (
          <>
            {methods.discord || methods.google ? <p className="auth-divider"><span>или по почте</span></p> : null}
            <EmailForm />
          </>
        ) : null}
        {!any ? (
          <p className="flex items-start gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">
            <Info className="mt-0.5 size-4 shrink-0 text-forest" aria-hidden />
            Вход ещё не настроен. Обратитесь к администратору QAUYM.
          </p>
        ) : null}
      </div>

      <p className="mt-5 text-sm text-muted">
        Ещё не в сообществе?{' '}
        {env.inviteUrl ? (
          <a className="link" href={env.inviteUrl} target="_blank" rel="noopener noreferrer">Вступить в Discord QAUYM</a>
        ) : (
          <span>Попросите приглашение у команды QAUYM.</span>
        )}
      </p>

      {dev.length ? (
        <section className="mt-10 rounded-[var(--radius-card)] border border-line p-5" aria-labelledby="dev-title">
          <h2 id="dev-title" className="text-base text-ink">Локальная разработка</h2>
          <p className="mb-3 mt-1 text-sm text-muted">Тестовые профили встроенной базы. На сервере этот блок не существует.</p>
          <ul className="grid gap-2">
            {dev.map((p) => (
              <li key={p.id}>
                <form action={devLoginAction}>
                  <input type="hidden" name="profileId" value={p.id} />
                  <button className="btn btn-ghost w-full justify-between">
                    <span>{p.display_name}</span>
                    <span className="text-xs text-muted">{p.headline}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </AuthFrame>
  );
}
