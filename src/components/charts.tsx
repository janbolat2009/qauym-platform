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

export function Ring({ value, max, size = 88, label, sub }: { value: number; max: number; size?: number; label: string; sub?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const r = 40;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${Math.round(pct * 100)}%`}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#eaf2ed" strokeWidth="10" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="#245945" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} className="transition-[stroke-dashoffset] duration-700 ease-[var(--ease-soft)]" />
      </svg>
      <div className="text-center">
        <div className="tabular font-display text-lg font-extrabold leading-none text-ink">{label}</div>
        {sub ? <div className="mt-0.5 text-[0.65rem] text-subtle">{sub}</div> : null}
      </div>
    </div>
  );
}
