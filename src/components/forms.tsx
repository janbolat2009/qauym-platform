'use client';

import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import { useDialogClose } from './client';

type Result = { ok: boolean; message?: string; error?: string; data?: Record<string, unknown>; at: number } | null;
type Action = (prev: Result, fd: FormData) => Promise<Result>;

export function ActionForm({
  action, children, className, resetOnSuccess = false, onSuccess, id, 'aria-label': ariaLabel, closeOnSuccess = false,
}: {
  closeOnSuccess?: boolean;
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  onSuccess?: (r: NonNullable<Result>) => void;
  id?: string;
  'aria-label'?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const seen = useRef<number | null>(null);
  const closeDialog = useDialogClose();
  useEffect(() => {
    if (!state || seen.current === state.at) return;
    seen.current = state.at;
    if (state.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(state);
      if (closeOnSuccess && closeDialog) closeDialog();
    }
  }, [state, resetOnSuccess, onSuccess, closeOnSuccess, closeDialog]);
  return (
    <form ref={ref} action={formAction} className={className} id={id} aria-label={ariaLabel} noValidate={false}>
      {children}
      <FormMessage state={state} />
    </form>
  );
}

export function FormMessage({ state }: { state: Result }) {
  return (
    <div aria-live="polite" role="status" className="empty:hidden">
      {state?.ok && state.message ? (
        <p key={state.at} className="mt-3 flex items-start gap-2 text-sm font-medium text-success animate-fade-in">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> {state.message}
        </p>
      ) : null}
      {state && !state.ok && state.error ? (
        <p key={state.at} className="mt-3 flex items-start gap-2 text-sm font-medium text-danger animate-fade-in">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {state.error}
        </p>
      ) : null}
    </div>
  );
}

export function SubmitButton({
  children, className = 'btn btn-primary', pendingLabel, name, value, disabled,
}: {
  children: ReactNode;
  className?: string;
  pendingLabel?: string;
  name?: string;
  value?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || disabled} aria-busy={pending} name={name} value={value}>
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}

/** Two-step destructive button: first click asks, second confirms. Keyboard and screen reader friendly. */
export function ConfirmSubmit({ children, confirmLabel = 'Подтвердить', className = 'btn btn-danger btn-sm' }: { children: ReactNode; confirmLabel?: string; className?: string }) {
  const [armed, setArmed] = useState(false);
  const { pending } = useFormStatus();
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(t);
  }, [armed]);
  if (!armed) {
    return (
      <button type="button" className={className} onClick={() => setArmed(true)}>
        {children}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button type="submit" className={clsx(className, 'ring-2 ring-danger/30')} disabled={pending} autoFocus>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        {confirmLabel}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setArmed(false)}>
        Отмена
      </button>
    </span>
  );
}
