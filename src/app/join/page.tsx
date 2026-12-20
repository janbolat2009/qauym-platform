import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthFrame } from '@/components/auth-frame';
import { getSession } from '@/server/auth/session';
import { env } from '@/server/env';
import { logoutAction, recheckAction } from '@/app/actions/auth';

export const metadata: Metadata = { title: 'Вступите в Discord QAUYM' };

export default async function JoinPage({ searchParams }: PageProps<'/join'>) {
  const s = await getSession();
  if (s.status === 'anonymous') redirect('/login');
  if (s.status === 'ok') redirect('/app');
  const sp = await searchParams;
  const checked = sp.checked === '1';
  const checkFailed = sp.error === 'check';
  return (
    <AuthFrame
      title="Остался один шаг"
      lead="Платформа открыта участникам Discord-сервера QAUYM. Мы проверили ваш аккаунт — он пока не состоит на сервере."
    >
      {checkFailed ? <p role="alert" className="mb-4 rounded-2xl bg-warning-soft px-4 py-3 text-sm font-medium text-warning">Discord сейчас не ответил на проверку. Мы не открываем кабинет без подтверждения — попробуйте через пару минут.</p> : null}
      {checked ? <p role="status" className="mb-4 rounded-2xl bg-warning-soft px-4 py-3 text-sm font-medium text-warning">Проверили снова — участие на сервере пока не найдено.</p> : null}
      <ol className="mb-6 grid gap-3 text-sm text-ink">
        <li className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-mist-soft font-bold text-forest">1</span> Вступите в Discord-сервер QAUYM тем же аккаунтом.</li>
        <li className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-mist-soft font-bold text-forest">2</span> Вернитесь сюда и нажмите «Проверить снова».</li>
      </ol>
      <div className="flex flex-col gap-3">
        {env.inviteUrl ? (
          <a href={env.inviteUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-lg">Вступить в Discord QAUYM</a>
        ) : (
          <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">Попросите ссылку-приглашение у команды QAUYM.</p>
        )}
        <form action={recheckAction}><button className="btn btn-secondary btn-lg w-full">Проверить снова</button></form>
        <form action={logoutAction}><button className="btn btn-ghost w-full">Выйти</button></form>
      </div>
    </AuthFrame>
  );
}
