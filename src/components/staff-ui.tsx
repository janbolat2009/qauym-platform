import type { ReactNode } from 'react';

/** Fixed rows of label + https link inputs (no client JS needed). */
export function MaterialFields({ rows = 3, legend = 'Материалы (необязательно)' }: { rows?: number; legend?: string }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="label mb-1">{legend}</legend>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr]">
          <label className="sr-only" htmlFor={`mat-l-${i}`}>Название материала {i + 1}</label>
          <input id={`mat-l-${i}`} name="matLabel" className="input" placeholder="Название" maxLength={120} />
          <label className="sr-only" htmlFor={`mat-u-${i}`}>Ссылка {i + 1}</label>
          <input id={`mat-u-${i}`} name="matUrl" type="url" inputMode="url" className="input" placeholder="https://…" maxLength={2000} />
        </div>
      ))}
    </fieldset>
  );
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warning' }) {
  return <p className={`rounded-2xl px-4 py-3 text-sm ${tone === 'warning' ? 'bg-warning-soft' : 'bg-mist-soft/70'} text-ink`}>{children}</p>;
}
