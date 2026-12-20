import clsx from 'clsx';

/** Accessible SVG bar chart. Values are real counts; the table fallback is for screen readers. */
export function BarChart({ data, label, height = 140, className, unit = '' }: {
  data: { key: string; label: string; value: number; secondary?: number }[];
  label: string;
  height?: number;
  className?: string;
  unit?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / Math.max(1, data.length);
  return (
    <figure className={clsx('w-full', className)}>
      <svg viewBox={`0 0 100 ${height / 2}`} preserveAspectRatio="none" className="block w-full" style={{ height }} aria-hidden>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1="0" x2="100" y1={(height / 2) * g} y2={(height / 2) * g} stroke="#d8e2d8" strokeDasharray="2 3" strokeWidth="0.7" vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => {
          const h = (d.value / max) * (height / 2 - 2);
          const s = d.secondary !== undefined ? (d.secondary / max) * (height / 2 - 2) : 0;
          return (
            <g key={d.key} className="origin-bottom animate-[bar-grow_520ms_var(--ease-soft)_both]" style={{ animationDelay: `${i * 18}ms`, transformBox: 'fill-box' }}>
              <title>{d.label}: {d.value}{unit}{d.secondary !== undefined ? ` · ${d.secondary}` : ''}</title>
              <rect x={i * w + w * 0.18} width={w * 0.64} y={height / 2 - h} height={Math.max(h, d.value > 0 ? 0.8 : 0)} rx="0.8" fill="#9fb7a5" />
              {s > 0 ? <rect x={i * w + w * 0.18} width={w * 0.64} y={height / 2 - s} height={s} rx="0.8" fill="#245945" /> : null}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex justify-between gap-1 text-[0.68rem] text-subtle tabular" aria-hidden>
        {data.map((d, i) => (
          <span key={d.key} className={clsx('flex-1 text-center', data.length > 10 && i % Math.ceil(data.length / 7) !== 0 && 'invisible')}>{d.label}</span>
        ))}
      </div>
      <figcaption className="sr-only">
        {label}:{' '}
        {data.map((d) => `${d.label} — ${d.value}${unit}${d.secondary !== undefined ? ` (верно ${d.secondary})` : ''}`).join('; ')}
      </figcaption>
      <style>{`@keyframes bar-grow { from { transform: scaleY(0); } to { transform: scaleY(1); } }`}</style>
    </figure>
  );
}

/** Keep the value inside the chart and render its label in the surrounding layout. */
export function Ring({ value, max, label }: { value: number; max: number; label: string }) {
  const fraction = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className="relative grid size-[5.5rem] shrink-0 place-items-center" role="img" aria-label={label}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--color-mist-soft)" strokeWidth="8" />
        {fraction > 0 && <circle cx="50" cy="50" r="42" fill="none" stroke="var(--color-forest)" strokeWidth="8"
          strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - fraction} />}
      </svg>
      <span className="relative tabular font-display text-lg font-semibold text-ink" aria-hidden>
        {max > 0 ? `${Math.round(fraction * 100)}%` : '—'}
      </span>
    </div>
  );
}
