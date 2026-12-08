import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthFrame } from '@/components/auth-frame';
import { getSession } from '@/server/auth/session';
import { logoutAction, recheckAction } from '@/app/actions/auth';

export const metadata: Metadata = { title: 'Проверка доступа' };

export default async function UnavailablePage({ searchParams }: PageProps<'/auth/unavailable'>) {
  const s = await getSession();
  if (s.status === 'anonymous') redirect('/login');
  if (s.status === 'ok') redirect('/app');
  if (s.status === 'not_member') redirect('/join');
  const checked = (await searchParams).checked === '1';
  return (
    <AuthFrame
      title="Не удалось проверить доступ"
      lead="Discord сейчас не ответил на проверку участия. Из соображений безопасности мы не открываем кабинет без подтверждения. Ваши данные в порядке."
    >
      {checked ? <p role="status" className="mb-4 rounded-2xl bg-warning-soft px-4 py-3 text-sm font-medium text-warning">Discord всё ещё недоступен. Попробуйте через пару минут.</p> : null}
      <div className="flex flex-col gap-3">
        <form action={recheckAction}><button className="btn btn-primary btn-lg w-full">Проверить снова</button></form>
        <form action={logoutAction}><button className="btn btn-ghost w-full">Выйти</button></form>
      </div>
    </AuthFrame>
  );
}
