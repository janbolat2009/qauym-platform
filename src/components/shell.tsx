'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';
import {
  Bell, BookOpen, CalendarDays, ClipboardList, GraduationCap, Home, LayoutGrid, LifeBuoy, LineChart, LogOut, Menu,
  MessageCircleQuestion, MessagesSquare, Search, Settings, ShieldCheck, Swords, Target, Trophy, Users, Building2, Wrench, X, Inbox,
} from 'lucide-react';
import type { NavGroup, NavIcon, NavItem } from '@/server/nav';
import { Logo } from './brand';
import { logoutAction,changeLanguageAction } from '@/app/actions/auth';
import { translate,type Language } from '@/lib/interface-language';

const ICONS: Record<NavIcon, typeof Home> = {
  home: Home, pods: Users, calendar: CalendarDays, assignments: ClipboardList, lessons: BookOpen, practice: Target,
  duels: Swords, leaderboard: Trophy, progress: LineChart, community: MessagesSquare, qa: MessageCircleQuestion,
  mentor: GraduationCap, ops: Wrench, org: Building2, support: LifeBuoy, admin: ShieldCheck, help: LifeBuoy,
  settings: Settings, prepare: LayoutGrid, tickets: Inbox,
};

function isActive(pathname: string, href: string) {
  if (href === '/app') return pathname === '/app';
  return pathname === href || pathname.startsWith(href + '/');
}

function NavigationPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={clsx('ml-auto size-3 shrink-0 rounded-full border border-current border-t-transparent', pending ? 'opacity-100 motion-safe:animate-spin' : 'opacity-0')} />;
}

function SideLink({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate?: () => void }) {
  const Icon = ICONS[item.icon];
  const on = isActive(pathname, item.href);
  return (
    <Link href={item.href} onClick={onNavigate} aria-current={on ? 'page' : undefined}
      className={clsx('group relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-[0.88rem] font-medium transition-colors duration-150',
        on ? 'bg-ivory/12 text-ivory' : 'text-ivory/75 hover:bg-ivory/8 hover:text-ivory')}>
      {on ? <span aria-hidden className="absolute -left-3 top-2 bottom-2 w-1 rounded-r-full bg-mint" /> : null}
      <Icon className={clsx('size-[18px] shrink-0', on ? 'text-mint' : 'text-ivory/60 group-hover:text-ivory/90')} aria-hidden />
      <span className="truncate">{item.label}</span>
      <NavigationPending />
    </Link>
  );
}

function NavContent({ groups, footer, pathname, onNavigate }: { groups: NavGroup[]; footer: NavItem[]; pathname: string; onNavigate?: () => void }) {
  return (
    <>
      <nav aria-label="Разделы кабинета" className="flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((g) => (
          <div key={g.label} className="mt-5 first:mt-2">
            <div className="mb-1.5 px-3 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-ivory/50">{g.label}</div>
            <ul className="grid gap-0.5">
              {g.items.map((i) => <li key={i.href}><SideLink item={i} pathname={pathname} onNavigate={onNavigate} /></li>)}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-ivory/10 px-3 py-3">
        <ul className="grid gap-0.5">
          {footer.map((i) => <li key={i.href}><SideLink item={i} pathname={pathname} onNavigate={onNavigate} /></li>)}
        </ul>
      </div>
    </>
  );
}

export function AppShell({
  groups, footer, mobile, user, unread, isDemo, children,language,
}: {
  groups: NavGroup[]; footer: NavItem[]; mobile: NavItem[];
  user: { name: string; avatarUrl: string | null; roleLabel: string };
  unread: number; isDemo: boolean; children: ReactNode;language:Language;
}) {
  const pathname = usePathname();
  const t=(value:string)=>translate(language,value);
  const [drawer, setDrawer] = useState(false);
  const reduce = useReducedMotion();
  const drawerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) { setSeenPath(pathname); setDrawer(false); }
  useEffect(() => {
    if (!drawer) return;
    const prev = document.activeElement as HTMLElement | null;
    const trigger = triggerRef.current;
    drawerRef.current?.querySelector<HTMLElement>('a,button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(false);
      if (e.key === 'Tab' && drawerRef.current) {
        const f = drawerRef.current.querySelectorAll<HTMLElement>('a,button,input');
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      (prev ?? trigger)?.focus();
    };
  }, [drawer]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[252px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-forest focus:px-4 focus:py-2 focus:text-white">К содержанию</a>

      {/* Desktop sidebar */}
      <aside className="on-dark sticky top-0 hidden h-dvh flex-col bg-forest-deep lg:flex">
        <div className="px-6 pb-2 pt-6"><Link href="/app" aria-label="Обзор"><Logo tone="light" size="sm" /></Link></div>
        <NavContent groups={groups} footer={footer} pathname={pathname} />
      </aside>

      <div className="min-w-0">
        {isDemo ? (
          <div className="bg-warning-soft px-4 py-1.5 text-center text-xs font-semibold text-warning">
            Демонстрация · все люди и данные вымышлены · реальные роли и данные недоступны
          </div>
        ) : null}
        <header className="sticky top-0 z-30 border-b border-line/80 bg-ivory/85 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-3 px-4 sm:px-6 lg:h-16 lg:px-8">
            <Link href="/app" className="lg:hidden" aria-label="Обзор"><Logo size="sm" /></Link>
            <form action="/app/search" role="search" className="relative hidden max-w-sm flex-1 md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
              <label htmlFor="top-search" className="sr-only">{t('Поиск по урокам и вопросам')}</label>
              <input id="top-search" name="q" type="search" placeholder={t('Поиск по урокам и вопросам')} className="input !min-h-10 !rounded-full !pl-9 text-sm" />
            </form>
            <div className="ml-auto flex items-center gap-1">
              <label className="sr-only" htmlFor="header-language">Language</label><select id="header-language" className="rounded-lg border border-line bg-surface px-2 py-2 text-sm" value={language} onChange={e=>{const fd=new FormData();fd.set('lang',e.target.value);void changeLanguageAction(fd);}}><option value="en">EN</option><option value="ru">RU</option><option value="kz">KZ</option></select>
              <Link href="/app/search" className="btn btn-ghost !px-2.5 md:hidden" aria-label="Поиск"><Search className="size-5" aria-hidden /></Link>
              <Link href="/app/notifications" className="btn btn-ghost relative !px-2.5" aria-label={unread ? `Уведомления: ${unread} новых` : 'Уведомления'}>
                <Bell className="size-5" aria-hidden />
                {unread ? <span className="tabular absolute right-1 top-1.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[0.62rem] font-bold leading-4 text-white">{unread > 9 ? '9+' : unread}</span> : null}
              </Link>
              <Link href="/app/settings" className="ml-1 hidden items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-mist-soft sm:flex">
                {user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatarUrl} alt="" className="size-8 rounded-full" />
                ) : (
                  <span aria-hidden className="grid size-8 place-items-center rounded-full bg-mist text-xs font-bold text-forest">{user.name.slice(0, 1)}</span>
                )}
                <span className="max-w-36 truncate text-sm font-semibold text-ink">{user.name}</span>
              </Link>
              <form action={logoutAction} className="hidden lg:block">
                <button className="btn btn-ghost !px-2.5" aria-label="Выйти" title="Выйти"><LogOut className="size-5" aria-hidden /></button>
              </form>
            </div>
          </div>
        </header>

        <main id="main" className="mx-auto max-w-[1200px] px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-16 lg:pt-8">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav aria-label="Основная навигация" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {mobile.map((i) => {
            const Icon = ICONS[i.icon];
            const on = i.href === '/app/prepare'
              ? ['/app/prepare', '/app/practice', '/app/lessons', '/app/assignments', '/app/duels', '/app/leaderboard', '/app/progress'].some((h) => isActive(pathname, h))
              : isActive(pathname, i.href);
            return (
              <li key={i.href}>
                <Link href={i.href} aria-current={on ? 'page' : undefined}
                  className={clsx('flex min-h-16 flex-col items-center justify-center gap-1 text-[0.68rem] font-semibold', on ? 'text-forest' : 'text-subtle')}>
                  <span className={clsx('grid h-7 w-12 place-items-center rounded-full transition-colors duration-200', on && 'bg-mist')}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  {i.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button ref={triggerRef} type="button" onClick={() => setDrawer(true)} aria-expanded={drawer} aria-controls="more-drawer"
              className="flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[0.68rem] font-semibold text-subtle">
              <span className="grid h-7 w-12 place-items-center"><Menu className="size-5" aria-hidden /></span>
              Ещё
            </button>
          </li>
        </ul>
      </nav>

      <AnimatePresence>
        {drawer ? (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.22 }}>
            <button type="button" aria-label="Закрыть меню" className="absolute inset-0 bg-ink/45" onClick={() => setDrawer(false)} tabIndex={-1} />
            <motion.div id="more-drawer" ref={drawerRef} role="dialog" aria-modal="true" aria-label="Все разделы"
              className="on-dark absolute inset-y-0 right-0 flex w-[min(86vw,320px)] flex-col bg-forest-deep pb-safe"
              initial={{ x: reduce ? 0 : '100%' }} animate={{ x: 0 }} exit={{ x: reduce ? 0 : '100%' }}
              transition={{ type: 'tween', duration: reduce ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}>
              <div className="flex items-center justify-between px-5 pt-5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-ivory">{user.name}</div>
                  <div className="truncate text-xs text-ivory/65">{user.roleLabel}</div>
                </div>
                <button type="button" onClick={() => setDrawer(false)} className="btn btn-ghost !px-2 text-ivory hover:!bg-ivory/10" aria-label="Закрыть меню">
                  <X className="size-5" aria-hidden />
                </button>
              </div>
              <NavContent groups={groups} footer={footer} pathname={pathname} onNavigate={() => setDrawer(false)} />
              <form action={logoutAction} className="border-t border-ivory/10 px-3 py-3">
                <button className="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-[0.88rem] font-medium text-ivory/80 hover:bg-ivory/8">
                  <LogOut className="size-[18px]" aria-hidden /> Выйти
                </button>
              </form>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
