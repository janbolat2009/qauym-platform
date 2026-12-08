'use client';

import { useState, useTransition } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { lessonProgressAction } from '@/app/actions/study';

export function CompleteButton({ lessonId, done }: { lessonId: string; done: boolean }) {
  const [isDone, setDone] = useState(done);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (isDone) return <p className="flex items-center gap-2 text-sm font-semibold text-success" role="status"><CheckCircle2 className="size-5" aria-hidden /> Урок просмотрен</p>;
  return (
    <div>
      <button type="button" className="btn btn-primary" disabled={pending} onClick={() => start(async () => {
        const r = await lessonProgressAction(lessonId, 0, true, 'manual');
        if (r?.ok) setDone(true); else setError(r?.error ?? 'Не удалось сохранить');
      })}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />} Отметить как просмотренный
      </button>
      {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}
    </div>
  );
}
