'use client';

import { ActionForm, SubmitButton } from '@/components/forms';
import { signInWithEmailAction } from '@/app/actions/auth';

export function EmailForm() {
  return (
    <ActionForm action={signInWithEmailAction} className="grid gap-3" aria-label="Вход по почте">
      <label className="field">
        Электронная почта
        <input className="input" type="email" name="email" required autoComplete="email" inputMode="email" placeholder="name@example.com" />
      </label>
      <SubmitButton className="btn btn-secondary btn-lg w-full" pendingLabel="Отправляем…">Получить ссылку для входа</SubmitButton>
    </ActionForm>
  );
}
