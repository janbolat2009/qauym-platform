import clsx from 'clsx';

const LATTICE =
  'M34.15 33.18L40.23 39.26M31.18 36.15L37.26 42.23M24.82 36.15L18.74 42.23M21.85 33.18L15.77 39.26M21.85 26.82L15.77 20.74M24.82 23.85L18.74 17.77M31.18 23.85L37.26 17.77M34.15 26.82L40.23 20.74';

/**
 * QAUYM mark — vector redraw of the original logo (public/brand/qauym-logo-original.png):
 * a lowercase "q" whose bowl holds a shanyrak lattice.
 */
export function Mark({ className, tone = 'brand', title }: { className?: string; tone?: 'brand' | 'light'; title?: string }) {
  const ring = tone === 'light' ? '#faf9f5' : '#101a16';
  const lattice = tone === 'light' ? '#a6d7b5' : '#2f7a55';
  // the brand ring follows --mark-ring so it turns white on the dark theme
  const ringStyle = tone === 'light' ? undefined : { stroke: 'var(--mark-ring, #101a16)' };
  return (
    <svg viewBox="4 6 52 54" className={className} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <g fill="none" strokeLinecap="round">
        <circle cx="28" cy="30" r="20.5" stroke={ring} strokeWidth="5" style={ringStyle} />
        <path d="M48.5 30v24" stroke={ring} strokeWidth="5" style={ringStyle} />
        <circle cx="28" cy="30" r="14.6" stroke={lattice} strokeWidth="2.2" />
        <circle cx="28" cy="30" r="3.6" stroke={lattice} strokeWidth="2.2" />
        <path d={LATTICE} stroke={lattice} strokeWidth="2.2" />
      </g>
    </svg>
  );
}

export function Logo({ className, tone = 'brand', size = 'md' }: { className?: string; tone?: 'brand' | 'light'; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={clsx('inline-flex items-center gap-2', className)}>
      <Mark tone={tone} className={clsx(size === 'sm' ? 'size-7' : size === 'lg' ? 'size-11' : 'size-9')} />
      <span
        className={clsx(
          'font-display font-extrabold tracking-[0.08em] leading-none',
          size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-3xl' : 'text-[1.35rem]',
          tone === 'light' ? 'logo-word-light' : 'logo-word',
        )}
      >
        QAUYM
      </span>
    </span>
  );
}
