'use client';

import { ActionForm, SubmitButton } from '@/components/forms';
import { onboardingAction } from '@/app/actions/auth';
import { translate,type Language } from '@/lib/interface-language';

const EXAMS = ['SAT', 'IELTS', 'AP', 'NUET'];

export function OnboardingForm({ name, tracks, goal,language }: { name: string; tracks: string[]; goal: string;language:Language }) {
  const t=(value:string)=>translate(language,value);
  return (
    <ActionForm action={onboardingAction} className="grid gap-6">
      <div className="field">
        <label className="label" htmlFor="ob-name">{t('Как вас называть')}</label>
        <input id="ob-name" name="displayName" className="input" defaultValue={name} required minLength={2} maxLength={80} autoComplete="nickname" />
      </div>
      <div className="field">
        <label className="label" htmlFor="ob-headline">{t('Кратко о себе')} <span className="font-normal text-subtle">{t('(необязательно)')}</span></label>
        <input id="ob-headline" name="headline" className="input" maxLength={120} placeholder="11 класс, Алматы" />
      </div>
      <fieldset>
        <legend className="label mb-2">{t('Направления подготовки')} <span className="font-normal text-subtle">{t('(необязательно)')}</span></legend>
        <div className="grid grid-cols-2 gap-2">
          {EXAMS.map((e) => (
            <label key={e} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line-strong bg-surface px-4 font-semibold has-[:checked]:border-forest has-[:checked]:bg-mist-soft has-[:checked]:text-forest">
              <input type="checkbox" name="examTracks" value={e} defaultChecked={tracks.includes(e)} className="size-5 accent-forest" />
              {e}
            </label>
          ))}
        </div>
        <p className="hint mt-2">{t('Нужно участникам программ подготовки. Сотрудникам команды можно пропустить.')}</p>
      </fieldset>
      <div className="field">
        <label className="label" htmlFor="ob-goal">{t('Ваша цель')} <span className="font-normal text-subtle">{t('(необязательно)')}</span></label>
        <textarea id="ob-goal" name="goal" className="input !min-h-20" maxLength={300} defaultValue={goal} />
      </div>
      <SubmitButton className="btn btn-primary btn-lg" pendingLabel={t('Сохраняем…')}>{t('Перейти в кабинет')}</SubmitButton>
    </ActionForm>
  );
}
