import clsx from 'clsx';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Info, Lock, XCircle, type LucideIcon } from 'lucide-react';

export function PageHeader({ title, description, actions, eyebrow, back }: {
  title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode; back?: { href: string; label: string };
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back ? (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-forest hover:underline">
            ← {back.label}
          </Link>
        ) : null}
        {eyebrow ? <div className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-calm">{eyebrow}</div> : null}
        <h1 className="text-[1.85rem] leading-tight tracking-tight text-ink sm:text-[2.2rem]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-[0.95rem] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Section({ title, action, children, className, id }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={clsx('mb-8', className)} id={id} aria-labelledby={id && title ? `${id}-title` : undefined}>
      {title || action ? (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title ? <h2 id={id ? `${id}-title` : undefined} className="text-lg text-ink">{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Card({ children, className, as: Tag = 'div', ...rest }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'article' | 'li' } & Omit<ComponentProps<'div'>, 'className' | 'children'>) {
  return <Tag className={clsx('card card-pad', className)} {...(rest as object)}>{children}</Tag>;
}

export function EmptyState({ icon: Icon = Info, title, text, action, className }: { icon?: LucideIcon; title: string; text?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx('flex flex-col items-center rounded-[var(--radius-card)] border border-dashed border-line-strong bg-surface/60 px-6 py-10 text-center', className)}>
      <span className="mb-3 grid size-11 place-items-center rounded-full bg-mist-soft text-forest"><Icon className="size-5" aria-hidden /></span>
      <p className="font-semibold text-ink">{title}</p>
      {text ? <p className="mt-1 max-w-md text-sm text-muted">{text}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand' | 'dark';
export function Badge({ tone = 'brand', children, icon: Icon, className }: { tone?: Tone; children: ReactNode; icon?: LucideIcon; className?: string }) {
  return (
    <span className={clsx('badge', tone !== 'brand' && `badge-${tone}`, className)}>
      {Icon ? <Icon className="size-3.5" aria-hidden /> : null}
      {children}
    </span>
  );
}

const SUBMISSION: Record<string, { tone: Tone; icon: LucideIcon; label: string }> = {
  on_time: { tone: 'success', icon: CheckCircle2, label: 'Сдано вовремя' },
  late: { tone: 'warning', icon: Clock, label: 'Сдано поздно' },
  pending: { tone: 'info', icon: Clock, label: 'Ожидает сдачи' },
  overdue: { tone: 'danger', icon: AlertTriangle, label: 'Просрочено' },
  closed_missing: { tone: 'neutral', icon: Lock, label: 'Приём закрыт' },
};
export function SubmissionBadge({ status }: { status: string }) {
  const s = SUBMISSION[status] ?? SUBMISSION.pending;
  return <Badge tone={s.tone} icon={s.icon}>{s.label}</Badge>;
}

const ATTENDANCE: Record<string, { tone: Tone; icon: LucideIcon; label: string }> = {
  present: { tone: 'success', icon: CheckCircle2, label: 'Присутствовал(а)' },
  absent: { tone: 'danger', icon: XCircle, label: 'Отсутствовал(а)' },
  excused: { tone: 'info', icon: Info, label: 'Уважительная причина' },
  unmarked: { tone: 'neutral', icon: Clock, label: 'Не отмечен' },
};
export function AttendanceBadge({ status }: { status: string }) {
  const s = ATTENDANCE[status] ?? ATTENDANCE.unmarked;
  return <Badge tone={s.tone} icon={s.icon}>{s.label}</Badge>;
}

export function DemoNote({ children = 'Пример — демонстрационные данные' }: { children?: ReactNode }) {
  return <Badge tone="warning" icon={Info}>{children}</Badge>;
}

export function Stat({ label, value, hint, className, icon: Icon }: { label: string; value: ReactNode; hint?: ReactNode; className?: string; icon?: LucideIcon }) {
  return (
    <div className={clsx('min-w-0', className)}>
      <div className="flex items-center justify-between gap-2 text-sm font-medium text-subtle">{label}{Icon ? <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mist-soft text-forest"><Icon className="size-4" aria-hidden /></span> : null}</div>
      <div className="tabular mt-2 font-display text-3xl font-extrabold text-ink">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-muted">{hint}</div> : null}
    </div>
  );
}

export function Avatar({ name, url, size = 36, className }: { name: string; url?: string | null; size?: number; className?: string }) {
  const initials = name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" width={size} height={size} className={clsx('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className={clsx('grid shrink-0 place-items-center rounded-full bg-mist font-semibold text-forest', className)} style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials || '•'}
    </span>
  );
}

export function ExamBadge({ exam }: { exam: string }) {
  return <span className="badge badge-neutral tracking-wide">{exam}</span>;
}

// ── form fields (server-safe; label is always linked to the control) ──
type FieldBase = { label: string; name: string; hint?: string; id?: string; className?: string };
export function TextField({ label, name, hint, id, className, ...rest }: FieldBase & Omit<ComponentProps<'input'>, 'name' | 'id' | 'className'>) {
  const fid = id ?? `f-${name}`;
  return (
    <div className={clsx('field', className)}>
      <label className="label" htmlFor={fid}>{label}{rest.required ? <span className="text-danger"> *</span> : null}</label>
      <input id={fid} name={name} className="input" aria-describedby={hint ? `${fid}-hint` : undefined} {...rest} />
      {hint ? <p id={`${fid}-hint`} className="hint">{hint}</p> : null}
    </div>
  );
}
export function TextArea({ label, name, hint, id, className, ...rest }: FieldBase & Omit<ComponentProps<'textarea'>, 'name' | 'id' | 'className'>) {
  const fid = id ?? `f-${name}`;
  return (
    <div className={clsx('field', className)}>
      <label className="label" htmlFor={fid}>{label}{rest.required ? <span className="text-danger"> *</span> : null}</label>
      <textarea id={fid} name={name} className="input" aria-describedby={hint ? `${fid}-hint` : undefined} {...rest} />
      {hint ? <p id={`${fid}-hint`} className="hint">{hint}</p> : null}
    </div>
  );
}
export function SelectField({ label, name, hint, id, className, options, ...rest }: FieldBase & { options: { value: string; label: string }[] } & Omit<ComponentProps<'select'>, 'name' | 'id' | 'className'>) {
  const fid = id ?? `f-${name}`;
  return (
    <div className={clsx('field', className)}>
      <label className="label" htmlFor={fid}>{label}{rest.required ? <span className="text-danger"> *</span> : null}</label>
      <select id={fid} name={name} className="input" aria-describedby={hint ? `${fid}-hint` : undefined} {...rest}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {hint ? <p id={`${fid}-hint`} className="hint">{hint}</p> : null}
    </div>
  );
}
export function Checkbox({ label, name, defaultChecked, value = 'on' }: { label: ReactNode; name: string; defaultChecked?: boolean; value?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="size-5 accent-forest" />
      <span>{label}</span>
    </label>
  );
}

export function ProgressBar({ value, max = 100, label, className }: { value: number; max?: number; label: string; className?: string }) {
  const pct = max > 0 && Number.isFinite(value) && Number.isFinite(max) ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  return (
    <div className={className}>
      <div className="h-2 overflow-hidden rounded-full bg-mist-soft" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-forest transition-[width] duration-500 ease-[var(--ease-soft)]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function KeyValue({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs font-semibold uppercase tracking-[0.06em] text-subtle">{k}</dt>
          <dd className="mt-0.5 text-sm text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
