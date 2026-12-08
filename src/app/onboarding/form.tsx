'use client';

import { ActionForm, SubmitButton } from '@/components/forms';
import { onboardingAction } from '@/app/actions/auth';

const EXAMS = ['SAT', 'IELTS', 'AP', 'NUET'];

export function OnboardingForm({ name, tracks, goal }: { name: string; tracks: string[]; goal: string }) {
  return (
    <ActionForm action={onboardingAction} className="grid gap-6">
      <div className="field">
        <label className="label" htmlFor="ob-name">Как вас называть</label>
        <input id="ob-name" name="displayName" className="input" defaultValue={name} required minLength={2} maxLength={80} autoComplete="nickname" />
      </div>
      <fieldset>
        <legend className="label mb-2">Направления подготовки</legend>
        <div className="grid grid-cols-2 gap-2">
          {EXAMS.map((e) => (
            <label key={e} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line-strong bg-surface px-4 font-semibold has-[:checked]:border-forest has-[:checked]:bg-mist-soft has-[:checked]:text-forest">
              <input type="checkbox" name="examTracks" value={e} defaultChecked={tracks.includes(e)} className="size-5 accent-forest" />
              {e}
            </label>
          ))}
        </div>
        <p className="hint mt-2">Это поможет Operations назначить вас в подходящий Pod. Изменить можно в настройках.</p>
      </fieldset>
      <div className="field">
        <label className="label" htmlFor="ob-goal">Ваша цель <span className="font-normal text-subtle">(необязательно)</span></label>
        <textarea id="ob-goal" name="goal" className="input !min-h-20" maxLength={300} defaultValue={goal} placeholder="Например: 7.0 на IELTS к маю" />
      </div>
      <SubmitButton className="btn btn-primary btn-lg" pendingLabel="Сохраняем…">Перейти в кабинет</SubmitButton>
    </ActionForm>
  );
}
