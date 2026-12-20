'use client';

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import Link, { useLinkStatus } from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';
import {
  Bell, BookOpen, Building2, CalendarDays, Check, ChevronDown, ChevronRight, ChevronsUpDown, ClipboardList, FolderKanban,
  GraduationCap, Home, Inbox, LayoutGrid, LifeBuoy, LineChart, Loader2, LogOut, Megaphone, Menu, MessageCircleQuestion,
  MessagesSquare, PanelLeftClose, PanelLeftOpen, Search, Settings, ShieldCheck, Swords, Target, Trophy, UserPlus, Users, Wrench, X, Library, ListChecks,
} from 'lucide-react';
import type { NavGroup, NavIcon, NavItem } from '@/server/nav';
import type { Workspace } from '@/server/authz';
import { Logo, Mark } from './brand';
import { logoutAction, changeLanguageAction, markNotificationsReadAction } from '@/app/actions/auth';
import type { Language } from '@/lib/interface-language';

const ICONS: Record<NavIcon, typeof Home> = {
  home: Home, pods: Users, calendar: CalendarDays, assignments: ClipboardList, lessons: BookOpen, practice: Target,
  duels: Swords, leaderboard: Trophy, progress: LineChart, community: MessagesSquare, qa: MessageCircleQuestion,
  mentor: GraduationCap, ops: Wrench, org: Building2, support: LifeBuoy, admin: ShieldCheck, help: LifeBuoy,
  settings: Settings, prepare: LayoutGrid, tickets: Inbox, tasks: ListChecks, departments: FolderKanban, people: Users,
  programs: Library, announcements: Megaphone, invite: UserPlus, search: Search,
};

export interface ShellNotification { id: string; title: string; body: string; link: string | null; created_at: string; read: boolean }
export interface ShellUser { name: string; avatarUrl: string | null; roles: string[] }

function isActive(pathname: string, href: string) {
  href = href.split('?')[0];
  if (href === '/app') return pathname === '/app';
  return pathname === href || pathname.startsWith(href + '/');
}
/** The most specific item wins, so /app/org/tasks does not also light up /app/org. */
function activeHref(pathname: string, items: NavItem[]) {
  return items.filter((i) => isActive(pathname, i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

function NavigationPending() {
  const { pending } = useLinkStatus();
  return <Loader2 aria-hidden className={clsx('ml-auto size-3.5 shrink-0 motion-safe:animate-spin', pending ? 'opacity-70' : 'opacity-0')} />;
}

function Initials({ name, url, size = 32 }: { name: string; url: string | null; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-mint font-display text-xs font-semibold text-forest-deep" style={{ width: size, height: size }}>{initials || '•'}</span>;
}

// ───────────── Sidebar collapse: a per-device preference, kept in localStorage ─────────────
const SIDEBAR_KEY = 'qauym.sidebar';
const sidebarListeners = new Set<() => void>();
const readCollapsed = () => { try { return localStorage.getItem(SIDEBAR_KEY) === 'collapsed'; } catch { return false; } };
function setCollapsed(value: boolean) {
  try { localStorage.setItem(SIDEBAR_KEY, value ? 'collapsed' : 'open'); } catch { /* private mode: keep it for this tab only */ }
  sidebarListeners.forEach((l) => l());
}
function useSidebarCollapsed() {
  return useSyncExternalStore(
    (cb) => { sidebarListeners.add(cb); window.addEventListener('storage', cb); return () => { sidebarListeners.delete(cb); window.removeEventListener('storage', cb); }; },
    readCollapsed,
    () => false,
  );
}

// ───────────── Popover: click outside or Esc closes, focus returns to the trigger ─────────────
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return { open, setOpen, ref, trigger };
}

const menuMotion = (reduce: boolean | null, from: 'top' | 'bottom' = 'top') => ({
  initial: reduce ? { opacity: 0 } : { opacity: 0, y: from === 'top' ? -6 : 6, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: reduce ? { opacity: 0 } : { opacity: 0, y: from === 'top' ? -4 : 4, scale: 0.98 },
  transition: { duration: reduce ? 0 : 0.18, ease: [0.2, 0, 0, 1] as const },
});

// ───────────── Workspace switcher ─────────────
function currentWorkspace(pathname: string, list: Workspace[]) {
  return list.filter((w) => w.href !== '/app' && isActive(pathname, w.href)).sort((a, b) => b.href.length - a.href.length)[0] ?? list[0];
}

function WorkspaceSwitcher({ list, pathname, onNavigate, compact = false }: { list: Workspace[]; pathname: string; onNavigate?: () => void; compact?: boolean }) {
  const { open, setOpen, ref: menuRef, trigger } = usePopover();
  const reduce = useReducedMotion();
  const id = useId();
  const current = currentWorkspace(pathname, list);
  const mark = (current.label.match(/\p{L}/u)?.[0] ?? '•').toUpperCase();
  if (list.length < 2) {
    if (compact) return <div className="mx-auto grid size-10 place-items-center rounded-lg border border-white/10 font-display text-sm font-semibold text-white" title={current.label} aria-label={current.label}>{mark}</div>;
    return (
      <div className="mx-3 px-3 py-2.5">
        <p className="truncate text-sm font-semibold text-white">{current.label}</p>
        <p className="truncate text-xs text-[#9fbcab]">{current.hint}</p>
      </div>
    );
  }
  return (
    <div className={clsx('relative', compact ? 'mx-auto w-10' : 'mx-3')}>
      <button ref={trigger} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id}
        aria-label={`Рабочая область: ${current.label}. Сменить`} title={compact ? current.label : undefined}
        className={clsx('flex w-full items-center rounded-lg border border-white/10 text-left transition-colors duration-150 hover:bg-white/8',
          compact ? 'size-10 justify-center font-display text-sm font-semibold text-white' : 'gap-3 px-3 py-2.5')}>
        {compact ? mark : (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">{current.label}</span>
              <span className="block truncate text-xs text-[#9fbcab]">{current.hint}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-[#9fbcab]" aria-hidden />
          </>
        )}
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div ref={menuRef} id={id} {...menuMotion(reduce)} style={{ transformOrigin: 'top' }}
            className={clsx('absolute z-50 overflow-hidden rounded-xl border border-line bg-surface p-1.5 text-ink shadow-[var(--shadow-lift)]',
              compact ? 'left-full top-0 ml-2 w-64' : 'inset-x-0 top-full mt-1')}>
            <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-subtle">Рабочие области</p>
            <ul>
              {list.map((w) => (
                <li key={w.key}>
                  <Link href={w.href} onClick={() => { setOpen(false); onNavigate?.(); }} aria-current={w.key === current.key ? 'page' : undefined}
                    className="flex min-h-11 items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-mist-soft">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{w.label}</span>
                      <span className="block truncate text-xs text-subtle">{w.hint}</span>
                    </span>
                    {w.key === current.key ? <Check className="size-4 text-forest" aria-hidden /> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ───────────── Sidebar navigation ─────────────
function NavContent({ groups, pathname, onNavigate, compact = false }: { groups: NavGroup[]; pathname: string; onNavigate?: () => void; compact?: boolean }) {
  const active = activeHref(pathname, groups.flatMap((g) => g.items));
  return (
    <nav aria-label="Разделы" className={clsx('flex-1 overflow-y-auto pb-4', compact ? 'px-2' : 'px-3')}>
      {groups.map((g) => (
        <div key={g.label} className={clsx('first:mt-4', compact ? 'mt-3 border-t border-white/10 pt-3 first:border-0 first:pt-0' : 'mt-6')}>
          {compact ? <span className="sr-only">{g.label}</span> : <div className="mb-1 px-3 text-xs font-semibold text-[#88a898]">{g.label}</div>}
          <ul className="grid gap-px">
            {g.items.map((item) => {
              const Icon = ICONS[item.icon];
              const on = item.href === active;
              return (
                <li key={item.href}>
                  <Link href={item.href} onClick={onNavigate} aria-current={on ? 'page' : undefined}
                    title={compact ? item.label : undefined} aria-label={compact ? item.label : undefined}
                    className={clsx('group flex min-h-10 items-center rounded-lg text-sm transition-colors duration-150',
                      compact ? 'justify-center' : 'gap-3 px-3',
                      on ? 'bg-white/12 font-semibold text-white' : 'text-[#c9dad0] hover:bg-white/6 hover:text-white')}>
                    <Icon className={clsx('size-[18px] shrink-0', on ? 'text-mint' : 'text-[#88a898] group-hover:text-[#c9dad0]')} aria-hidden />
                    {compact ? null : <><span className="truncate">{item.label}</span><NavigationPending /></>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function UserMenu({ user, footer, language, compact = false }: { user: ShellUser; footer: NavItem[]; language: Language; compact?: boolean }) {
  const { open, setOpen, ref: menuRef, trigger } = usePopover();
  const reduce = useReducedMotion();
  const id = useId();
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const setLanguage = async (lang: string) => {
    setPending(lang);
    const fd = new FormData();
    fd.set('lang', lang);
    await changeLanguageAction(fd);
    setPending(null);
    router.refresh();
  };
  return (
    <div className="relative">
      <button ref={trigger} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id}
        aria-label={compact ? `${user.name}, меню профиля` : undefined} title={compact ? user.name : undefined}
        className={clsx('flex w-full items-center rounded-lg text-left transition-colors duration-150 hover:bg-white/8', compact ? 'justify-center py-2' : 'gap-3 px-2.5 py-2')}>
        <Initials name={user.name} url={user.avatarUrl} />
        {compact ? null : (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">{user.name}</span>
              <span className="block truncate text-xs text-[#9fbcab]">{user.roles[0]}</span>
            </span>
            <ChevronDown className={clsx('size-4 shrink-0 text-[#9fbcab] transition-transform duration-200', open && 'rotate-180')} aria-hidden />
          </>
        )}
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div ref={menuRef} id={id} {...menuMotion(reduce, 'bottom')}
            className={clsx('absolute z-50 rounded-xl border border-line bg-surface p-1.5 text-ink shadow-[var(--shadow-lift)]',
              compact ? 'bottom-0 left-full ml-2 w-64' : 'inset-x-0 bottom-full mb-1')}>
            {user.roles.length > 1 ? (
              <div className="border-b border-line px-2.5 pb-2 pt-1.5">
                <p className="text-xs font-semibold text-subtle">Ваши роли</p>
                <ul className="mt-1 grid gap-0.5 text-sm">{user.roles.map((r) => <li key={r} className="truncate">{r}</li>)}</ul>
              </div>
            ) : null}
            <ul className="py-1">
              {footer.map((i) => {
                const Icon = ICONS[i.icon];
                return (
                  <li key={i.href}>
                    <Link href={i.href} onClick={() => setOpen(false)} className="flex min-h-10 items-center gap-3 rounded-lg px-2.5 text-sm hover:bg-mist-soft">
                      <Icon className="size-4 text-subtle" aria-hidden /> {i.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-line px-2.5 py-2">
              <p className="mb-1.5 text-xs font-semibold text-subtle" id={`${id}-lang`}>Язык интерфейса</p>
              <div className="grid grid-cols-3 gap-1" role="group" aria-labelledby={`${id}-lang`}>
                {([['ru', 'Рус'], ['kz', 'Қаз'], ['en', 'Eng']] as const).map(([l, label]) => (
                  <button key={l} type="button" onClick={() => setLanguage(l)} aria-pressed={language === l} disabled={pending !== null}
                    className="chip justify-center !min-h-9">{pending === l ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : label}</button>
                ))}
              </div>
            </div>
            <form action={logoutAction} className="border-t border-line pt-1">
              <button className="flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 text-sm text-danger hover:bg-danger-soft">
                <LogOut className="size-4" aria-hidden /> Выйти
              </button>
            </form>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ───────────── Breadcrumbs ─────────────
const SEGMENTS: Record<string, string> = {
  app: 'Обзор', org: 'Организация', departments: 'Департаменты', tasks: 'Задачи', projects: 'Проекты', team: 'Команда',
  events: 'Мероприятия', announcements: 'Объявления', resources: 'Ресурсы', history: 'История', people: 'Люди',
  invitations: 'Приглашения', programs: 'Программы', calendar: 'Мероприятия', settings: 'Настройки', notifications: 'Уведомления',
  search: 'Поиск', admin: 'Администрирование', ops: 'Study Pods', pods: 'Pod', mentor: 'Менторство', lessons: 'Уроки',
  practice: 'Практика', assignments: 'Задания', progress: 'Прогресс', community: 'Сообщество', qa: 'Вопросы и ответы',
  help: 'Помощь', support: 'Обращения', prepare: 'Учёба', reports: 'Отчёты', feedback: 'Отзывы', banks: 'Банки вопросов',
  schedule: 'Вопрос дня', applications: 'Заявки', new: 'Новый', personal: 'Личные', roles: 'Роли',
  operations_programs: 'Operations and Programs', mass_media: 'Mass Media', partnerships: 'Partnerships', hr: 'HR',
  tech_staff: 'Tech and Staff', duels: 'Дуэли', leaderboard: 'Рейтинг', tickets: 'Обращения',
};

function Breadcrumbs({ pathname }: { pathname: string }) {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const crumbs = parts.map((seg, i) => ({
    href: '/' + parts.slice(0, i + 1).join('/'),
    label: SEGMENTS[seg] ?? (/^[0-9a-f-]{8,}$/i.test(seg) ? 'Подробнее' : decodeURIComponent(seg)),
  }));
  // /app/departments/events is the Events department, not the generic events section
  if (parts[1] === 'departments' && parts[2] === 'events') crumbs[2].label = 'Events';
  return (
    <nav aria-label="Навигационная цепочка" className="hidden min-w-0 md:block">
      <ol className="flex min-w-0 items-center gap-1 text-sm">
        {crumbs.map((c, i) => (
          <li key={c.href} className="flex min-w-0 items-center gap-1">
            {i > 0 ? <ChevronRight className="size-3.5 shrink-0 text-line-strong" aria-hidden /> : null}
            {i === crumbs.length - 1
              ? <span aria-current="page" className="truncate font-semibold text-ink">{c.label}</span>
              : <Link href={c.href} className="truncate text-subtle hover:text-ink">{c.label}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

// ───────────── Notification center ─────────────
function formatWhen(iso: string) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'только что';
  if (mins < 60) return `${mins} мин назад`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} ч назад`;
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Asia/Almaty' });
}

function NotificationCenter({ unread, items }: { unread: number; items: ShellNotification[] }) {
  const { open, setOpen, ref: menuRef, trigger } = usePopover();
  const reduce = useReducedMotion();
  const router = useRouter();
  const id = useId();
  const [marking, setMarking] = useState(false);
  const markAll = async () => {
    setMarking(true);
    await markNotificationsReadAction();
    setMarking(false);
    router.refresh();
  };
  return (
    <div className="relative">
      <button ref={trigger} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id}
        className="btn btn-ghost relative !min-h-10 !px-2.5" aria-label={unread ? `Уведомления: ${unread} новых` : 'Уведомления'}>
        <Bell className="size-5" aria-hidden />
        {unread ? <span className="tabular absolute right-1 top-1 grid min-w-[18px] place-items-center rounded-full bg-gold px-1 text-[0.65rem] font-bold leading-[18px] text-white">{unread > 9 ? '9+' : unread}</span> : null}
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div ref={menuRef} id={id} role="dialog" aria-label="Уведомления" {...menuMotion(reduce)} style={{ transformOrigin: 'top right' }}
            className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-lift)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[380px]">
            <div className="flex min-h-14 items-center justify-between gap-3 border-b border-line px-4">
              <h2 className="text-h3">Уведомления</h2>
              {unread ? (
                <button type="button" onClick={markAll} disabled={marking} className="btn btn-ghost btn-sm">
                  {marking ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Check className="size-3.5" aria-hidden />} Прочитать все
                </button>
              ) : null}
            </div>
            {items.length ? (
              <ul className="row-list max-h-[min(60dvh,420px)] overflow-y-auto">
                {items.map((n) => {
                  const body = (
                    <>
                      <span aria-hidden className={clsx('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-gold')} />
                      <span className="min-w-0 flex-1">
                        <span className={clsx('block text-sm', n.read ? 'text-muted' : 'font-semibold text-ink')}>{n.title}</span>
                        {n.body ? <span className="mt-0.5 line-clamp-2 block text-xs text-subtle">{n.body}</span> : null}
                        <span className="mt-1 block text-xs text-subtle">{formatWhen(n.created_at)}</span>
                      </span>
                    </>
                  );
                  return (
                    <li key={n.id}>
                      {n.link ? <Link href={n.link} onClick={() => setOpen(false)} className="row-link !items-start">{body}</Link> : <div className="row-link !items-start">{body}</div>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="px-4 py-8 text-center text-sm text-muted">Пока ничего нет. Здесь появятся задачи, объявления и изменения ролей.</p>
            )}
            <Link href="/app/notifications" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-3 text-center text-sm font-semibold text-forest hover:bg-mist-soft">
              Все уведомления
            </Link>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ───────────── Command palette: sections plus live search over Supabase data ─────────────
interface SearchHit { type: string; title: string; subtitle?: string | null; href: string }

function CommandPalette({ dialog, shortcuts }: { dialog: RefObject<HTMLDialogElement | null>; shortcuts: NavItem[] }) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [cursor, setCursor] = useState(0);
  const router = useRouter();
  const listId = useId();
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setState('loading');
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal, headers: { accept: 'application/json' } });
        if (!res.ok) throw new Error(String(res.status));
        const j = (await res.json()) as { results: SearchHit[] };
        setHits(j.results);
        setState('idle');
        setCursor(0);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setState('error');
      }
    }, 220);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q]);
  const shownHits = q.length >= 2 ? hits ?? [] : [];
  const nav = shortcuts.filter((i) => !q || i.label.toLocaleLowerCase('ru').includes(q.toLocaleLowerCase('ru'))).slice(0, 8);
  const all: { key: string; href: string; node: ReactNode }[] = [
    ...shownHits.map((h, i) => ({ key: `h${i}`, href: h.href, node: <><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{h.title}</span>{h.subtitle ? <span className="block truncate text-xs text-subtle">{h.subtitle}</span> : null}</span><span className="shrink-0 text-xs text-subtle">{h.type}</span></> })),
    ...nav.map((i) => { const Icon = ICONS[i.icon]; return { key: i.href, href: i.href, node: <><Icon className="size-4 shrink-0 text-subtle" aria-hidden /><span className="text-sm">{i.label}</span></> }; }),
  ];
  const close = () => dialog.current?.close();
  const go = (href: string) => { close(); router.push(href); };
  return (
    <dialog ref={dialog} onClose={() => { setQuery(''); setHits(null); setState('idle'); }} aria-label="Поиск и быстрый переход"
      className="qa-dialog fixed inset-x-0 top-[10dvh] m-auto mt-0 max-h-[75dvh] w-[min(94vw,600px)] overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink shadow-[var(--shadow-lift)] backdrop:bg-ink/35"
      onClick={(e) => { if (e.target === dialog.current) close(); }}>
      <div className="flex items-center gap-3 border-b border-line px-4">
        {state === 'loading' ? <Loader2 className="size-5 shrink-0 animate-spin text-forest" aria-hidden /> : <Search className="size-5 shrink-0 text-subtle" aria-hidden />}
        <input value={query} onChange={(e) => setQuery(e.target.value)} type="search" autoFocus role="combobox" aria-expanded={all.length > 0} aria-controls={listId}
          aria-activedescendant={all[cursor] ? `${listId}-${cursor}` : undefined} aria-label="Поиск"
          placeholder="Программы, мероприятия, люди, задачи" className="min-h-14 min-w-0 flex-1 bg-transparent text-[0.95rem] outline-none"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, all.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (all[cursor]) go(all[cursor].href);
              else if (q) go(`/app/search?q=${encodeURIComponent(q)}`);
            }
          }} />
        <button type="button" onClick={close} className="btn btn-ghost btn-sm !px-2" aria-label="Закрыть"><X className="size-4" aria-hidden /></button>
      </div>
      <div className="max-h-[calc(75dvh-3.5rem)] overflow-y-auto p-2" aria-live="polite">
        {state === 'error' ? <p className="px-3 py-4 text-sm text-danger">Поиск не ответил. Проверьте соединение и попробуйте ещё раз.</p> : null}
        {q.length >= 2 && hits && !hits.length && state === 'idle' ? <p className="px-3 py-4 text-sm text-muted">По запросу «{q}» ничего не нашлось.</p> : null}
        <ul id={listId} role="listbox" aria-label="Результаты">
          {all.map((r, i) => (
            <li key={r.key} id={`${listId}-${i}`} role="option" aria-selected={i === cursor}>
              <Link href={r.href} onClick={close} onMouseEnter={() => setCursor(i)}
                className={clsx('flex min-h-11 items-center gap-3 rounded-lg px-3 py-2', i === cursor ? 'bg-mist-soft' : '')}>{r.node}</Link>
            </li>
          ))}
        </ul>
        {q.length >= 2 ? (
          <Link href={`/app/search?q=${encodeURIComponent(q)}`} onClick={close} className="mt-1 flex min-h-11 items-center gap-3 rounded-lg border-t border-line px-3 text-sm font-semibold text-forest hover:bg-mist-soft">
            <Search className="size-4" aria-hidden /> Все результаты
          </Link>
        ) : null}
      </div>
    </dialog>
  );
}

// ───────────── Shell ─────────────
export function AppShell({ groups, footer, mobile, user, unread, notifications, workspaces, children, language }: {
  groups: NavGroup[]; footer: NavItem[]; mobile: NavItem[]; user: ShellUser; unread: number; notifications: ShellNotification[];
  workspaces: Workspace[]; children: ReactNode; language: Language;
}) {
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const collapsed = useSidebarCollapsed();
  const reduce = useReducedMotion();
  const drawerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const palette = useRef<HTMLDialogElement>(null);
  const shortcuts = [...groups.flatMap((g) => g.items), ...footer];
  const openPalette = useCallback(() => { if (!palette.current?.open) palette.current?.showModal(); }, []);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setCollapsed(!readCollapsed());
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (palette.current?.open) palette.current.close();
        else openPalette();
      }
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [openPalette]);

  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) { setSeenPath(pathname); setDrawer(false); }
  useEffect(() => {
    if (!drawer) return;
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
      trigger?.focus();
    };
  }, [drawer]);

  const mobileActive = activeHref(pathname, mobile);

  return (
    <div className={clsx('workspace-shell min-h-dvh lg:grid', collapsed ? 'lg:grid-cols-[72px_minmax(0,1fr)]' : 'lg:grid-cols-[264px_minmax(0,1fr)]')}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-forest focus:px-4 focus:py-2 focus:text-white">К содержанию</a>

      <aside className="workspace-sidebar on-dark sticky top-0 hidden h-dvh flex-col lg:flex" aria-label="Боковая панель">
        <div className={clsx('flex items-center pb-4 pt-5', collapsed ? 'flex-col gap-3 px-2' : 'justify-between px-6')}>
          <Link href="/app" aria-label="QAUYM, обзор">{collapsed ? <Mark tone="light" className="size-8" /> : <Logo size="sm" tone="light" />}</Link>
          <button type="button" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed} aria-label={collapsed ? 'Развернуть боковую панель (Ctrl B)' : 'Свернуть боковую панель (Ctrl B)'}
            title={collapsed ? 'Развернуть (Ctrl B)' : 'Свернуть (Ctrl B)'}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-[#9fbcab] transition-colors duration-150 hover:bg-white/10 hover:text-white">
            {collapsed ? <PanelLeftOpen className="size-[18px]" aria-hidden /> : <PanelLeftClose className="size-[18px]" aria-hidden />}
          </button>
        </div>
        <WorkspaceSwitcher list={workspaces} pathname={pathname} compact={collapsed} />
        <NavContent groups={groups} pathname={pathname} compact={collapsed} />
        <div className={clsx('border-t border-white/10', collapsed ? 'p-2' : 'p-3')}><UserMenu user={user} footer={footer} language={language} compact={collapsed} /></div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-ivory/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-3 px-4 sm:px-6 lg:h-16 lg:px-10">
            <Link href="/app" className="lg:hidden" aria-label="QAUYM, обзор"><Logo size="sm" /></Link>
            <Breadcrumbs pathname={pathname} />
            <div className="ml-auto flex items-center gap-1.5">
              <button type="button" onClick={openPalette} aria-label="Поиск (Ctrl K)"
                className="flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-subtle transition-colors duration-150 hover:border-line-strong hover:text-ink sm:w-64">
                <Search className="size-4 shrink-0" aria-hidden />
                <span className="hidden truncate sm:inline">Поиск</span>
                <kbd className="ml-auto hidden rounded border border-line px-1.5 font-sans text-[0.7rem] sm:block">Ctrl K</kbd>
              </button>
              <NotificationCenter unread={unread} items={notifications} />
            </div>
          </div>
        </header>

        <main id="main" className="mx-auto max-w-[1240px] px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-16 lg:pt-9">
          {children}
        </main>
      </div>

      <CommandPalette dialog={palette} shortcuts={shortcuts} />

      <nav aria-label="Основная навигация" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {mobile.map((i) => {
            const Icon = ICONS[i.icon];
            const on = i.href === mobileActive;
            return (
              <li key={i.href}>
                <Link href={i.href} aria-current={on ? 'page' : undefined}
                  className={clsx('flex min-h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-semibold transition-colors duration-150', on ? 'text-forest' : 'text-subtle')}>
                  <span className={clsx('grid h-7 w-12 place-items-center rounded-full transition-colors duration-200', on && 'bg-mist')}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="max-w-full truncate px-1">{i.label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button ref={triggerRef} type="button" onClick={() => setDrawer(true)} aria-expanded={drawer} aria-controls="more-drawer"
              className="flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[0.7rem] font-semibold text-subtle">
              <span className="grid h-7 w-12 place-items-center"><Menu className="size-5" aria-hidden /></span>
              Ещё
            </button>
          </li>
        </ul>
      </nav>

      <AnimatePresence>
        {drawer ? (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }}>
            <button type="button" aria-label="Закрыть меню" className="absolute inset-0 bg-ink/45" onClick={() => setDrawer(false)} tabIndex={-1} />
            <motion.div id="more-drawer" ref={drawerRef} role="dialog" aria-modal="true" aria-label="Все разделы"
              className="workspace-sidebar on-dark pb-safe absolute inset-y-0 right-0 flex w-[min(88vw,340px)] flex-col"
              initial={{ x: reduce ? 0 : '100%' }} animate={{ x: 0 }} exit={{ x: reduce ? 0 : '100%' }}
              transition={{ type: 'tween', duration: reduce ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}>
              <div className="flex items-center justify-between px-4 pb-3 pt-4">
                <Logo size="sm" tone="light" />
                <button type="button" onClick={() => setDrawer(false)} className="grid size-11 place-items-center rounded-lg text-white hover:bg-white/10" aria-label="Закрыть меню">
                  <X className="size-5" aria-hidden />
                </button>
              </div>
              <WorkspaceSwitcher list={workspaces} pathname={pathname} onNavigate={() => setDrawer(false)} />
              <NavContent groups={groups} pathname={pathname} onNavigate={() => setDrawer(false)} />
              <div className="border-t border-white/10 p-3"><UserMenu user={user} footer={footer} language={language} /></div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
