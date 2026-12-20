'use client';

import { useId, useState, useTransition } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { changeLanguageAction } from '@/app/actions/auth';
import { translate, type Language } from '@/lib/interface-language';

const LANGUAGES = [
  { value: 'ru', name: 'Русский', tag: 'ru' },
  { value: 'kz', name: 'Қазақша', tag: 'kk' },
  { value: 'en', name: 'English', tag: 'en' },
] as const;

export function LanguagePicker({ language }: { language: Language }) {
  const id = useId();
  const reduce = useReducedMotion();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function choose(value: Language) {
    if (pending || value === language) return;
    setFailed(false);
    startTransition(async () => {
      const data = new FormData();
      data.set('lang', value);
      try {
        await changeLanguageAction(data);
      } catch {
        // An open tab from before a deploy can hold stale server-action ids. The language is still
        // stored as a cookie, so save it here and reload: the page then renders in the new language.
        document.cookie = `kaum_language=${value}; path=/; max-age=31536000; SameSite=Lax`;
        if (document.cookie.includes(`kaum_language=${value}`)) window.location.reload();
        else setFailed(true);
      }
    });
  }

  return (
    <div className="language-picker" aria-busy={pending}>
      <p id={id} className="mb-2 text-xs font-semibold text-subtle">{translate(language, 'Язык интерфейса')}</p>
      <div className="lang-track grid grid-cols-3 gap-1" role="group" aria-labelledby={id}>
        {LANGUAGES.map(({ value, name, tag }) => (
          <button key={value} type="button" lang={tag} aria-pressed={value === language}
            aria-disabled={pending || undefined} onClick={() => choose(value)}
            className="lang-btn workspace-control relative isolate min-h-10 min-w-0 rounded-lg px-1 text-xs font-semibold text-muted aria-pressed:text-forest">
            {value === language && <motion.span aria-hidden layoutId={reduce ? undefined : id}
              transition={{ duration: reduce ? 0 : 0.18 }} className="lang-thumb absolute inset-0 -z-10" />}
            {name}
          </button>
        ))}
      </div>
      {failed && <p role="alert" className="mt-2 text-xs text-danger">{translate(language, 'Не удалось изменить язык. Попробуйте снова.')}</p>}
    </div>
  );
}
