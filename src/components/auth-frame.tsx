import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './brand';

export function AuthFrame({ children, title, lead }: { children: ReactNode; title: string; lead?: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <svg aria-hidden viewBox="0 0 400 400" className="pointer-events-none absolute -right-40 -top-40 size-[36rem] text-mist" fill="none" stroke="currentColor">
        <circle cx="200" cy="200" r="198" strokeWidth="1.5" />
        <circle cx="200" cy="200" r="150" strokeWidth="1.5" strokeDasharray="3 7" />
        <circle cx="200" cy="200" r="96" strokeWidth="1.5" />
      </svg>
      <header className="relative mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" aria-label="QAUYM — на главную"><Logo size="sm" /></Link>
      </header>
      <main id="main" className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-16 sm:px-0">
        <h1 className="text-[2rem] leading-tight text-forest sm:text-[2.4rem]">{title}</h1>
        {lead ? <div className="mt-3 text-[0.95rem] leading-relaxed text-muted">{lead}</div> : null}
        <div className="mt-8">{children}</div>
      </main>
    </div>
  );
}
