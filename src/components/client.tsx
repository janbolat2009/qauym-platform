'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import clsx from 'clsx';

/** URL-driven tabs with a sliding indicator. Each tab is a real link (deep-linkable, works without JS). */
export function LinkTabs({ tabs, param, className, layoutId = 'tab-indicator' }: {
  tabs: { value: string; label: ReactNode; href: string }[];
  param?: string;
  className?: string;
  layoutId?: string;
}) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const reduce = useReducedMotion();
  const active = param
    ? tabs.find((t) => t.value === (sp.get(param) ?? tabs[0].value))?.value
    : [...tabs].sort((a, b) => b.href.length - a.href.length).find((t) => pathname === t.href || pathname.startsWith(t.href + '/'))?.value ?? tabs[0].value;
  return (
    <nav className={clsx('-mx-1 mb-6 overflow-x-auto', className)} aria-label="Разделы">
      <ul className="flex min-w-max gap-1 border-b border-line px-1">
        {tabs.map((t) => {
          const on = t.value === active;
          return (
            <li key={t.value} className="relative">
              <Link href={t.href} aria-current={on ? 'page' : undefined} scroll={false}
                className={clsx('inline-flex min-h-11 items-center px-3 text-sm font-semibold transition-colors duration-150', on ? 'text-forest' : 'text-subtle hover:text-ink')}>
                {t.label}
              </Link>
              {on ? (
                <motion.span layoutId={layoutId} className="absolute inset-x-2 -bottom-px h-[3px] rounded-full bg-forest"
                  transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 42 }} />
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Native <dialog>: focus is trapped and restored by the browser, Esc closes. */
export function Dialog({ trigger, title, children, triggerClassName = 'btn btn-primary', description, wide }: {
  trigger: ReactNode; title: string; children: ReactNode; triggerClassName?: string; description?: string; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <>
      <button type="button" className={triggerClassName} onClick={() => setOpen(true)} aria-haspopup="dialog">{trigger}</button>
      <dialog ref={ref} onClose={() => setOpen(false)} aria-labelledby={`${title}-dlg`}
        className={clsx('qa-dialog m-auto w-[calc(100%-1.5rem)] rounded-[var(--radius-card)] border border-line bg-surface p-0 text-ink shadow-[var(--shadow-lift)] backdrop:bg-ink/40', wide ? 'max-w-2xl' : 'max-w-lg')}
        onClick={(e) => { if (e.target === ref.current) setOpen(false); }}>
        {open ? (
          <div className="max-h-[85dvh] overflow-y-auto p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 id={`${title}-dlg`} className="text-xl">{title}</h2>
                {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
              </div>
              <button type="button" className="btn btn-ghost btn-sm -mr-2 -mt-1 !px-2" onClick={() => setOpen(false)} aria-label="Закрыть">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <DialogContext close={() => setOpen(false)}>{children}</DialogContext>
          </div>
        ) : null}
      </dialog>
      <style>{`.qa-dialog[open]{animation:dlg-in var(--dur-modal) var(--ease-soft)}.qa-dialog[open]::backdrop{animation:fade-in var(--dur-modal) ease}@keyframes dlg-in{from{opacity:0;transform:translateY(12px) scale(.985)}to{opacity:1;transform:none}}`}</style>
    </>
  );
}

const DialogCloseCtx = createContext<(() => void) | null>(null);
function DialogContext({ children, close }: { close: () => void; children: ReactNode }) {
  return <DialogCloseCtx.Provider value={close}>{children}</DialogCloseCtx.Provider>;
}
/** Inside a <Dialog>: returns a function that closes it (null outside dialogs). */
export const useDialogClose = () => useContext(DialogCloseCtx);

/** Reveals children with a short fade-up on first mount (skipped under reduced motion). */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} initial={reduce ? false : { opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.42, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}
