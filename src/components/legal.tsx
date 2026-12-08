import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './brand';

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10 sm:px-8">
      <Link href="/" aria-label="QAUYM — на главную"><Logo size="sm" /></Link>
      <main id="main" className="mt-10">
        <p className="badge badge-warning">Черновик — требует юридической проверки</p>
        <h1 className="mt-4 text-[2rem] text-forest">{title}</h1>
        <div className="mt-6 grid gap-5 text-[0.95rem] leading-relaxed text-ink [&_h2]:mt-4 [&_h2]:text-lg [&_ul]:list-disc [&_ul]:pl-5">{children}</div>
      </main>
    </div>
  );
}
