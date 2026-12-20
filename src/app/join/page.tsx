import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ArrowUpRight, Link2, RefreshCw } from 'lucide-react';
import { AuthFrame } from '@/components/auth-frame';
import { SubmitButton } from '@/components/forms';
import { getSession } from '@/server/auth/session';
import { env } from '@/server/env';
import { authSettings } from '@/server/supabase/server';
import { linkDiscordAction, logoutAction, recheckAction } from '@/app/actions/auth';

export const metadata: Metadata = { title: 'Discord QAUYM' };

export default async function JoinPage({ searchParams }: PageProps<'/join'>) {
  const session = await getSession();
  if (session.status === 'anonymous') redirect('/login');
  if (session.status === 'no_profile') redirect('/auth/complete');
  if (session.status === 'ok') redirect('/app');

  const sp = await searchParams;
  const { reason } = session;
  const needsLink = reason === 'link';
  const discordEnabled = !needsLink || (await authSettings()).discord;
  const failure = sp.error === 'link'
    ? 'Не удалось привязать Discord. Проверьте, что этот аккаунт ещё не привязан к другому профилю QAUYM, и попробуйте снова.'
    : sp.error === 'unavailable' || !discordEnabled
      ? 'Вход через Discord сейчас недоступен. Попробуйте позже или обратитесь в команду QAUYM.'
      : reason === 'check' || sp.error === 'check'
        ? 'Не удалось подтвердить участие на сервере. Попробуйте проверить ещё раз через пару минут.'
        : null;

  return (
    <AuthFrame
      title={needsLink ? 'Подключите Discord' : 'Подтвердите участие'}
      lead={needsLink
        ? 'Привяжите Discord к своему аккаунту QAUYM. Затем мы проверим ваше участие на сервере.'
        : 'Для доступа к кабинету нужно состоять на Discord-сервере QAUYM.'}
    >
      {failure && <p role="alert" className="mb-4 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">{failure}</p>}
      {!failure && reason === 'not_member' && <p role="status" className="mb-4 text-sm text-muted">
        {sp.checked === '1' ? 'Повторная проверка пока не нашла ваше участие. ' : ''}
        Вступите с тем же Discord-аккаунтом и дождитесь завершения проверки правил сервера.
      </p>}
      {reason === 'reconnect' && <p className="mb-4 text-sm text-muted">Для повторной проверки войдите через свой привязанный Discord.</p>}
      <div className="grid gap-3">
        {needsLink && discordEnabled && (
          <form action={linkDiscordAction}>
            <SubmitButton className="btn btn-primary btn-lg w-full" pendingLabel="Открываем Discord…"><Link2 className="size-4" aria-hidden /> Привязать Discord</SubmitButton>
          </form>
        )}
        {env.inviteUrl && <a href={env.inviteUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-lg">
          Вступить в Discord QAUYM <ArrowUpRight className="size-4" aria-hidden />
        </a>}
        {!needsLink && (
          <form action={recheckAction}>
            <SubmitButton className="btn btn-primary btn-lg w-full" pendingLabel="Проверяем участие…"><RefreshCw className="size-4" aria-hidden /> Проверить снова</SubmitButton>
          </form>
        )}
        <form action={logoutAction}><SubmitButton className="btn btn-ghost w-full">Выйти</SubmitButton></form>
      </div>
    </AuthFrame>
  );
}
