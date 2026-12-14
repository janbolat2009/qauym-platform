import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AlertCircle, Info } from 'lucide-react';
import { AuthFrame } from '@/components/auth-frame';
import { discordConfigured, env, googleConfigured } from '@/server/env';
import { getSession } from '@/server/auth/session';
import { DEMO_PERSONAS } from '@/server/db/seed';
import { DemoForm } from './demo-form';
import { cookies } from 'next/headers';
import { languageOf,translate } from '@/lib/interface-language';

export const metadata: Metadata = { title: 'Вход' };

const ERRORS: Record<string, string> = {
  denied: 'Вход отменён в Discord. Попробуйте ещё раз, когда будете готовы.',
  state: 'Сессия входа устарела. Начните вход заново.',
  provider: 'Discord сейчас не ответил. Попробуйте через минуту.',
  not_configured: 'Вход через Discord ещё не настроен администратором платформы.',
};

function DiscordIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden fill="currentColor">
      <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.6 0L8.6 3a19.5 19.5 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18a19.7 19.7 0 0 0 6 3l1.3-2a12.7 12.7 0 0 1-2-1l.5-.4a14 14 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.6 19.6 0 0 0 6-3c.5-5.1-.8-9.6-3.6-13.6ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
    </svg>
  );
}

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const s = await getSession();
  if (s.status === 'ok') redirect('/app');
  const sp = await searchParams;
  const error = typeof sp.error === 'string' ? ERRORS[sp.error] : undefined;
  const configured = discordConfigured();
  const lang=languageOf((await cookies()).get('kaum_language')?.value);
  const t=(value:string)=>translate(lang,value);
  const lead=lang==='en'?'Sign in with Google or Discord. If you already have a profile, connect the second account in settings.':lang==='kz'?'Google немесе Discord арқылы кір. Профилің бар болса, екінші аккаунтты баптауларда байланыстыр.':'Войдите через Google или Discord. Если у вас уже есть профиль, привяжите второй аккаунт в настройках.';
  return (
    <AuthFrame title={t('Вход в QAUYM')} lead={lead}>
      {error ? (
        <p role="alert" className="mb-5 flex items-start gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
        </p>
      ) : null}
      {googleConfigured()?<a href="/api/auth/google/start" className="btn btn-secondary btn-lg mb-3 w-full">{t('Войти через Google')}</a>:null}
      {configured ? (
        <a href="/api/auth/discord/start" className="btn btn-lg w-full bg-[#5865F2] text-white hover:bg-[#4752c4]">
          <DiscordIcon /> {t('Войти через Discord')}
        </a>
      ) : (
        <p className="flex items-start gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">
          <Info className="mt-0.5 size-4 shrink-0 text-forest" aria-hidden />
          Вход через Discord появится после того, как администратор подключит приложение Discord и сервер.
        </p>
      )}
      <p className="mt-4 text-sm text-muted">
        Ещё не в сообществе?{' '}
        {env.inviteUrl ? (
          <a className="link" href={env.inviteUrl} target="_blank" rel="noopener noreferrer">Вступить в Discord QAUYM</a>
        ) : (
          <span>Попросите приглашение у команды QAUYM.</span>
        )}
      </p>

      {env.demoMode ? (
        <section className="mt-10 rounded-[var(--radius-card)] border border-warning/30 bg-warning-soft/60 p-5" aria-labelledby="demo-title">
          <h2 id="demo-title" className="flex items-center gap-2 text-lg text-ink">
            Демонстрация <span className="badge badge-warning">вымышленные данные</span>
          </h2>
          <p className="mb-4 mt-1 text-sm text-muted">
            Посмотрите платформу глазами разных ролей. Все люди и записи синтетические; демо-аккаунты не имеют доступа к реальным данным и ролям.
          </p>
          <DemoForm personas={DEMO_PERSONAS.map((p) => ({ key: p.key, name: p.name, blurb: p.blurb }))} />
        </section>
      ) : null}
    </AuthFrame>
  );
}
