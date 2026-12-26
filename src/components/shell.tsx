'use client';

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import Link, { useLinkStatus } from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, useDragControls, useReducedMotion } from 'motion/react';
import clsx from 'clsx';
import {
  Bell, BookOpen, Building2, CalendarDays, Check, ChevronDown, ChevronRight, ChevronsUpDown, ClipboardList, FolderKanban,
  GraduationCap, Home, Inbox, LayoutGrid, LifeBuoy, LineChart, Loader2, LogOut, Megaphone, Menu, MessageCircleQuestion,
  MessagesSquare, Moon, PanelLeftClose, Search, Settings, ShieldCheck, Swords, Target, Trophy, UserPlus, Users, Wrench, X, Library, ListChecks,
} from 'lucide-react';
import type { NavGroup, NavIcon, NavItem } from '@/server/nav';
import type { Workspace } from '@/server/authz';
import { Logo, Mark } from './brand';
import { logoutAction, markNotificationsReadAction } from '@/app/actions/auth';
import { translate, type Language } from '@/lib/interface-language';
import { LanguagePicker } from './language-picker';
import { ThemeToggle } from './theme-toggle';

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

function trapDialogFocus(event: ReactKeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
}

function NavigationPending() {
  const { pending } = useLinkStatus();
  return <Loader2 aria-hidden className={clsx('ml-auto size-3.5 shrink-0 motion-safe:animate-spin', pending ? 'opacity-70' : 'opacity-0')} />;
}

function MobileNavIcon({ icon: Icon, active }: { icon: typeof Home; active: boolean }) {
  const { pending } = useLinkStatus();
  const reduce = useReducedMotion();
  return <motion.span className="grid place-items-center" key={active ? 'active' : 'idle'}
    initial={reduce || !active ? false : { y: 3, scale: 0.82 }}
    animate={{ y: 0, scale: 1 }}
    transition={{ duration: reduce ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
    aria-busy={pending}>
    {pending ? <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden /> : <Icon className="size-5" aria-hidden />}
  </motion.span>;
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

function WorkspaceSwitcher({ list, pathname, language, compact = false }: { list: Workspace[]; pathname: string; language: Language; compact?: boolean }) {
  const { open, setOpen, ref: menuRef, trigger } = usePopover();
  const reduce = useReducedMotion();
  const id = useId();
  const current = currentWorkspace(pathname, list);
  const mark = (current.label.match(/\p{L}/u)?.[0] ?? '•').toUpperCase();
  const badge = <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg border border-white/15 bg-white/5 font-display text-sm font-semibold text-white">{mark}</span>;
  const text = (
    <span className={clsx('side-fade min-w-0 flex-1', compact && 'side-fade-off')}>
      <span className="block truncate text-sm font-semibold text-white">{current.label}</span>
      <span className="block truncate text-xs text-[#9fbcab]">{current.hint}</span>
    </span>
  );
  if (list.length < 2) {
    return (
      <div className="mx-4 flex items-center gap-3 overflow-hidden" title={compact ? current.label : undefined}>
        {badge}{text}
      </div>
    );
  }
  return (
    <div className="relative mx-4">
      <button ref={trigger} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id}
        aria-label={`Рабочая область: ${current.label}. Сменить`} title={compact ? current.label : undefined}
        className="side-item flex w-full items-center gap-3 overflow-hidden rounded-lg text-left hover:bg-white/8">
        {badge}{text}
        <ChevronsUpDown className={clsx('side-fade mr-2 size-4 shrink-0 text-[#9fbcab]', compact && 'side-fade-off')} aria-hidden />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div ref={menuRef} id={id} {...menuMotion(reduce)} style={{ transformOrigin: 'top' }}
            className={clsx('absolute z-50 overflow-hidden rounded-xl border border-line bg-surface p-1.5 text-ink shadow-[var(--shadow-lift)]',
              compact ? 'left-full top-0 ml-2 w-64' : 'inset-x-0 top-full mt-1')}>
            <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-subtle">{translate(language, 'Рабочие области')}</p>
            <ul>
              {list.map((w) => (
                <li key={w.key}>
                  <Link href={w.href} onClick={() => { setOpen(false); }} aria-current={w.key === current.key ? 'page' : undefined}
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
function NavContent({ groups, pathname, compact = false }: { groups: NavGroup[]; pathname: string; compact?: boolean }) {
  const active = activeHref(pathname, groups.flatMap((g) => g.items));
  return (
    <nav aria-label="Разделы" className="no-scrollbar flex-1 overflow-y-auto overflow-x-hidden px-4 pb-4">
      {groups.map((g, gi) => (
        <div key={g.label} className={clsx('relative', gi === 0 ? 'mt-4' : 'mt-6')}>
          <div className={clsx('side-fade mb-1 h-4 truncate px-[11px] text-xs font-semibold text-[#88a898]', compact && 'side-fade-off')}>{g.label}</div>
          {gi > 0 ? <span aria-hidden className={clsx('side-divider absolute inset-x-0 top-[-14px] h-px bg-white/10', compact ? 'opacity-100' : 'opacity-0')} /> : null}
          <ul className="grid gap-0.5">
            {g.items.map((item) => {
              const Icon = ICONS[item.icon];
              const on = item.href === active;
              return (
                <li key={item.href}>
                  <Link href={item.href} prefetch={true} aria-current={on ? 'page' : undefined}
                    title={compact ? item.label : undefined}
                    className={clsx('side-item group flex min-h-10 items-center gap-3 overflow-hidden rounded-lg pl-[11px] pr-3 text-sm',
                      on ? 'bg-white/12 font-semibold text-white' : 'text-[#c9dad0] hover:bg-white/8 hover:text-white')}>
                    <Icon className={clsx('side-icon size-[18px] shrink-0', on ? 'text-mint' : 'text-[#88a898] group-hover:text-white')} aria-hidden />
                    <span className={clsx('side-fade truncate', compact && 'side-fade-off')}>{item.label}</span>
                    {compact ? null : <NavigationPending />}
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
  return (
    <div className="relative">
      <button ref={trigger} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id}
        aria-label={`${user.name}, меню профиля`} title={compact ? user.name : undefined}
        className="side-item workspace-control flex w-full items-center gap-3 overflow-hidden rounded-lg p-1 text-left hover:bg-white/8">
        <Initials name={user.name} url={user.avatarUrl} />
        <span className={clsx('side-fade min-w-0 flex-1', compact && 'side-fade-off')}>
          <span className="block truncate text-sm font-semibold text-white">{user.name}</span>
          <span className="block truncate text-xs text-[#9fbcab]">{user.roles[0]}</span>
        </span>
        <ChevronDown className={clsx('side-fade mr-1 size-4 shrink-0 text-[#9fbcab] transition-transform duration-200', compact && 'side-fade-off', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div ref={menuRef} id={id} {...menuMotion(reduce, 'bottom')}
            className={clsx('absolute z-50 rounded-xl border border-line bg-surface p-1.5 text-ink shadow-[var(--shadow-lift)]',
              compact ? 'bottom-0 left-full ml-2 w-64' : 'inset-x-0 bottom-full mb-1')}>
            {user.roles.length > 1 ? (
              <div className="border-b border-line px-2.5 pb-2 pt-1.5">
                <p className="text-xs font-semibold text-subtle">{translate(language, 'Ваши роли')}</p>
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
            <div className="border-t border-line px-2.5 py-2"><LanguagePicker language={language} /></div>
            <form action={logoutAction} className="border-t border-line pt-1">
              <button className="flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 text-sm text-danger hover:bg-danger-soft">
                <LogOut className="size-4" aria-hidden /> {translate(language, 'Выйти')}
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
  invitations: 'Приглашения', core: 'Core team', programs: 'Программы', calendar: 'Мероприятия', settings: 'Настройки', notifications: 'Уведомления',
  search: 'Поиск', admin: 'Администрирование', ops: 'Study Pods', pods: 'Pod', mentor: 'Менторство', lessons: 'Уроки',
  practice: 'Практика', assignments: 'Задания', progress: 'Прогресс', community: 'Сообщество', qa: 'Вопросы и ответы',
  help: 'Помощь', support: 'Обращения', prepare: 'Учёба', reports: 'Отчёты', feedback: 'Отзывы', banks: 'Банки вопросов',
  schedule: 'Вопрос дня', applications: 'Заявки', new: 'Новый', personal: 'Личные', roles: 'Роли',
  operations_programs: 'Operations and Programs', mass_media: 'Mass Media', partnerships: 'Partnerships', hr: 'HR',
  tech_staff: 'Tech and Staff', duels: 'Дуэли', leaderboard: 'Рейтинг', tickets: 'Обращения',
};

function Breadcrumbs({ pathname, language }: { pathname: string; language: Language }) {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const crumbs = parts.map((seg, i) => ({
    href: '/' + parts.slice(0, i + 1).join('/'),
    label: translate(language, SEGMENTS[seg] ?? (/^[0-9a-f-]{8,}$/i.test(seg) ? 'Подробнее' : seg)),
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
function NotificationCenter({ unread, items, language }: { unread: number; items: ShellNotification[]; language: Language }) {
  const t = (value: string) => translate(language, value);
  const dialog = useRef<HTMLDialogElement>(null);
  const backdrop = useRef(false);
  const pathname = usePathname();
  const [marking, setMarking] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => dialog.current?.close();
  useEffect(() => { dialog.current?.close(); }, [pathname]);
  const markAll = async () => {
    setMarking(true);
    setFailed(false);
    try {
      await markNotificationsReadAction();
    } catch {
      setFailed(true);
    } finally {
      setMarking(false);
    }
  };
  const date = new Intl.DateTimeFormat(language === 'kz' ? 'kk-KZ' : language === 'en' ? 'en-GB' : 'ru-RU',
    { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog" aria-controls="notification-center"
        className="btn btn-secondary relative !min-h-10 !px-2.5" aria-label={unread ? `${t('Уведомления')} (${unread})` : t('Уведомления')}>
        <Bell className="size-5" aria-hidden />
        {unread > 0 && <span className="tabular absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-forest px-1 text-[0.6rem] font-bold leading-4 text-white">{unread > 9 ? '9+' : unread}</span>}
      </button>
      <dialog ref={dialog} id="notification-center" className="mobile-sheet notification-sheet" aria-labelledby="notification-heading"
        onKeyDown={trapDialogFocus}
        onPointerDown={(event) => { backdrop.current = event.target === event.currentTarget; }}
        onClick={(event) => { if (backdrop.current && event.target === event.currentTarget) close(); }}>
        <div className="flex max-h-[inherit] min-h-0 flex-col">
          <div className="grid h-6 shrink-0 place-items-center sm:hidden" aria-hidden><span className="h-1 w-9 rounded-full bg-line-strong" /></div>
          <div className="flex items-center gap-3 border-b border-line px-5 py-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-mist-soft text-forest"><Bell className="size-5" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <h2 id="notification-heading" className="text-h2">{t('Уведомления')}</h2>
              <p className="text-xs text-subtle">{unread ? `${t('Непрочитанные')}: ${unread}` : t('Всё прочитано')}</p>
            </div>
            <button type="button" autoFocus className="btn btn-ghost !px-2" onClick={close} aria-label={t('Закрыть меню')}><X className="size-5" aria-hidden /></button>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-3 py-3">
            {unread > 0 && <div className="mb-2 flex justify-end px-1">
              <button type="button" onClick={markAll} disabled={marking} aria-busy={marking} className="btn btn-ghost btn-sm">
                {marking ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}{t('Прочитать все')}
              </button>
            </div>}
            {failed && <p role="alert" className="mb-3 px-2 text-sm text-danger">{t('Не удалось сохранить. Попробуйте снова.')}</p>}
            {items.length ? (
              <ul className="grid gap-2">
                {items.map((item) => {
                  const content = <>
                    <span className={clsx('mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg', item.read ? 'bg-ivory text-subtle' : 'bg-mist text-forest')}><Bell className="size-4" aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <span className={clsx('block wrap-break-word text-sm', item.read ? 'font-medium' : 'font-semibold')}>{item.title}</span>
                      {item.body && <span className="mt-1 line-clamp-3 block text-xs leading-relaxed text-muted">{item.body}</span>}
                      <time dateTime={item.created_at} className="mt-2 block text-[0.68rem] text-subtle">{date.format(new Date(item.created_at))}</time>
                    </span>
                    {!item.read && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-forest" aria-label={t('Непрочитанные')} />}
                  </>;
                  return <li key={item.id} className={clsx('notification-item rounded-xl border', item.read ? 'border-line bg-surface' : 'border-sage bg-mist-soft/40')}>
                    {item.link ? <Link href={item.link} onNavigate={close} className="flex items-start gap-3 rounded-xl p-3 hover:bg-mist-soft">{content}</Link>
                      : <div className="flex items-start gap-3 p-3">{content}</div>}
                  </li>;
                })}
              </ul>
            ) : <div className="px-4 py-9 text-center">
              <span className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl border border-line-strong bg-ivory text-calm"><Bell className="size-7" strokeWidth={1.5} aria-hidden /></span>
              <h3 className="text-h3">{t('Новых уведомлений нет.')}</h3>
              <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-muted">{t('Здесь появятся напоминания о встречах, заданиях и событиях.')}</p>
            </div>}
          </div>
          <div className="notification-footer shrink-0 border-t border-line bg-ivory/60 p-4">
            <Link href="/app/notifications" onNavigate={close} className="btn btn-secondary w-full">{t('Все уведомления')}<ChevronRight className="size-4" aria-hidden /></Link>
          </div>
        </div>
      </dialog>
    </>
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

/** Long section names get hyphenation points so they wrap inside a narrow tile instead of spilling out of it. */
const SOFT_BREAKS: Record<string, string> = {
  'Администрирование': 'Админи\u00ADстри\u00ADрование', 'Администрация': 'Админи\u00ADстрация', 'Administration': 'Admin\u00ADistration',
  'Департаменты': 'Депар\u00ADтаменты', 'Приглашения': 'Приглаше\u00ADния', 'Организация': 'Организа\u00ADция',
  'Әкімшілік': 'Әкім\u00ADшілік',
};
const softBreaks = (label: string) => SOFT_BREAKS[label] ?? label;

function MobileSheet({ dialog, groups, footer, pathname, language }: {
  dialog: RefObject<HTMLDialogElement | null>; groups: NavGroup[]; footer: NavItem[]; pathname: string; language: Language;
}) {
  const reduce = useReducedMotion();
  const drag = useDragControls();
  const backdrop = useRef(false);
  const stillSwipeStart = useRef<number | null>(null);
  const t = (value: string) => translate(language, value);
  const close = () => dialog.current?.close();
  const active = activeHref(pathname, [...groups.flatMap((group) => group.items), ...footer]);
  return (
    <dialog ref={dialog} id="more-sheet" className="mobile-sheet lg:hidden" aria-labelledby="more-heading"
      onKeyDown={trapDialogFocus}
      onPointerDown={(event) => { backdrop.current = event.target === event.currentTarget; }}
      onClick={(event) => { if (backdrop.current && event.target === event.currentTarget) close(); }}>
      <motion.div className="flex max-h-[inherit] min-h-0 flex-col bg-surface"
        drag={reduce ? false : 'y'} dragControls={drag} dragListener={false} dragSnapToOrigin
        dragConstraints={{ top: 0, bottom: 128 }} dragElastic={0.08}
        onDragEnd={(_, info) => { if (info.offset.y > 72 || info.velocity.y > 500) close(); }}>
        <div className="grid h-7 shrink-0 touch-none cursor-grab place-items-center active:cursor-grabbing"
          aria-hidden onPointerDown={(event) => {
            if (!reduce) drag.start(event);
            else {
              stillSwipeStart.current = event.clientY;
              event.currentTarget.setPointerCapture(event.pointerId);
            }
          }}
          onPointerCancel={() => { stillSwipeStart.current = null; }}
          onPointerUp={(event) => {
            const start = stillSwipeStart.current;
            stillSwipeStart.current = null;
            if (start !== null && event.clientY - start > 72) close();
          }}>
          <span className="h-1 w-9 rounded-full bg-line-strong" />
        </div>
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-line px-4 pb-2 sm:px-5">
          <h2 id="more-heading" className="text-h2">{t('Ещё')}</h2>
          <button type="button" autoFocus onClick={close} className="btn btn-ghost !px-3" aria-label={t('Закрыть меню')}>
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="mobile-sheet-scroll no-scrollbar min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5">
          <nav aria-label={t('Дополнительные разделы')} className="py-4">
            <ul className="grid grid-cols-3 gap-2.5">
              {[...groups.flatMap((group) => group.items), ...footer].map((item, index) => {
                const Icon = ICONS[item.icon];
                return (
                  <li key={item.href} className="more-grid-item min-w-0" style={{ '--i': index } as CSSProperties}>
                    <Link href={item.href} prefetch={true} onNavigate={close} aria-current={item.href === active ? 'page' : undefined}
                      className="workspace-control more-tile">
                      <span className="more-tile-icon"><Icon className="size-6" strokeWidth={1.6} aria-hidden /></span>
                      <span className="more-tile-label">{softBreaks(item.label)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="sheet-rise sheet-row mb-3 flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-ivory text-forest"><Moon className="size-[18px]" aria-hidden /></span>
            <span className="min-w-0 flex-1 text-sm font-semibold">{t('Тёмная тема')}</span>
            <ThemeToggle language={language} />
          </div>
          <div className="sheet-rise pb-3"><LanguagePicker language={language} /></div>
          <form action={logoutAction} className="sheet-rise border-t border-line pt-1">
            <button className="workspace-control flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-sm font-medium text-danger hover:bg-danger-soft">
              <LogOut className="size-4" aria-hidden /> {t('Выйти')}
            </button>
          </form>
        </div>
      </motion.div>
    </dialog>
  );
}

// ───────────── Shell ─────────────
export function AppShell({ groups, footer, mobile, user, unread, notifications, workspaces, children, language }: {
  groups: NavGroup[]; footer: NavItem[]; mobile: NavItem[]; user: ShellUser; unread: number; notifications: ShellNotification[];
  workspaces: Workspace[]; children: ReactNode; language: Language;
}) {
  const pathname = usePathname();
  const collapsed = useSidebarCollapsed();
  const sheet = useRef<HTMLDialogElement>(null);
  const palette = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLElement>(null);
  const previousLanguage = useRef(language);
  const reduce = useReducedMotion();
  const t = (value: string) => translate(language, value);
  const shortcuts = [...groups.flatMap((group) => group.items), ...footer];
  const openPalette = useCallback(() => { if (!palette.current?.open && !sheet.current?.open) palette.current?.showModal(); }, []);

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
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeSheetOnDesktop = () => { if (desktop.matches) sheet.current?.close(); };
    document.addEventListener('keydown', keydown);
    desktop.addEventListener('change', closeSheetOnDesktop);
    return () => {
      document.removeEventListener('keydown', keydown);
      desktop.removeEventListener('change', closeSheetOnDesktop);
    };
  }, [openPalette]);
  useEffect(() => { sheet.current?.close(); }, [pathname]);
  useEffect(() => {
    if (previousLanguage.current === language) return;
    previousLanguage.current = language;
    if (reduce || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const transition = main.current?.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 190, easing: 'ease-out' });
    return () => transition?.cancel();
  }, [language, reduce]);

  const studyRoutes = /^\/app\/(prepare|practice|assignments|lessons|progress|pods|duels|leaderboard|community|qa)(\/|$)/;
  const mobileActive = mobile.some((item) => item.href === '/app/prepare') && studyRoutes.test(pathname)
    ? '/app/prepare' : activeHref(pathname, mobile);
  const primary = new Set(mobile.map((item) => item.href));
  const visibleRoutes = new Set([...primary, ...shortcuts.map((item) => item.href)]);
  const additional: NavGroup[] = groups.map((group) => ({ ...group, items: group.items.filter((item) => !primary.has(item.href)) }));
  const additionalWorkspaces = workspaces.filter((item) => !visibleRoutes.has(item.href)).map((item) => ({
    href: item.href, label: t(item.label), icon: 'departments' as const,
  }));
  if (additionalWorkspaces.length) additional.unshift({ label: t('Рабочие области'), items: additionalWorkspaces });

  return (
    <div className={clsx('workspace-shell shell-grid min-h-dvh lg:grid', collapsed ? 'lg:grid-cols-[72px_minmax(0,1fr)]' : 'lg:grid-cols-[264px_minmax(0,1fr)]')}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-forest focus:px-4 focus:py-2 focus:text-white">{t('К содержанию')}</a>

      <aside className="workspace-sidebar on-dark sticky top-0 hidden h-dvh flex-col lg:flex" aria-label={t('Боковая панель')}>
        <Link href="/app" aria-label={`QAUYM · ${t('Обзор')}`} className="flex items-center gap-2 overflow-hidden px-5 pb-4 pt-5">
          <Mark tone="light" className="size-8 shrink-0" />
          <span className={clsx('side-fade font-display text-lg font-extrabold leading-none tracking-[0.08em] text-white', collapsed && 'side-fade-off')}>QAUYM</span>
        </Link>
        <WorkspaceSwitcher list={workspaces} pathname={pathname} language={language} compact={collapsed} />
        <NavContent groups={groups} pathname={pathname} compact={collapsed} />
        <div className="mx-4 border-t border-white/10 pt-2">
          <button type="button" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}
            title={`${collapsed ? t('Развернуть боковую панель') : t('Свернуть боковую панель')} (Ctrl B)`}
            className="side-item group flex min-h-10 w-full items-center gap-3 overflow-hidden rounded-lg pl-[11px] pr-3 text-sm text-[#9fbcab] hover:bg-white/8 hover:text-white">
            <PanelLeftClose className={clsx('side-icon size-[18px] shrink-0 transition-transform duration-300 [transition-timing-function:var(--ease-soft)]', collapsed && 'rotate-180')} aria-hidden />
            <span className={clsx('side-fade truncate', collapsed && 'side-fade-off')}>{collapsed ? t('Развернуть боковую панель') : t('Свернуть боковую панель')}</span>
          </button>
        </div>
        <div className="p-4 pt-2"><UserMenu user={user} footer={footer} language={language} compact={collapsed} /></div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-ivory/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-3 px-4 sm:px-6 lg:h-16 lg:px-10">
            <Link href="/app" className="lg:hidden" aria-label={`QAUYM · ${t('Обзор')}`}><Logo size="sm" /></Link>
            <Breadcrumbs pathname={pathname} language={language} />
            <div className="ml-auto flex items-center gap-1.5">
              <button type="button" onClick={openPalette} aria-label={`${t('Поиск')} (Ctrl K)`}
                className="workspace-control flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-subtle hover:border-line-strong hover:text-ink sm:w-64">
                <Search className="size-4 shrink-0" aria-hidden />
                <span className="hidden truncate sm:inline">{t('Поиск')}</span>
                <kbd className="ml-auto hidden rounded border border-line px-1.5 font-sans text-[0.7rem] sm:block">Ctrl K</kbd>
              </button>
              <ThemeToggle language={language} className="hidden sm:inline-block" />
              <NotificationCenter unread={unread} items={notifications} language={language} />
            </div>
          </div>
        </header>

        <main id="main" ref={main} className="workspace-main mx-auto max-w-[1240px] px-4 pt-6 sm:px-6 lg:px-10 lg:pt-9">
          {children}
        </main>
      </div>

      <CommandPalette dialog={palette} shortcuts={shortcuts} />

      <nav aria-label={t('Основная навигация')} className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {mobile.map((item) => {
            const Icon = ICONS[item.icon];
            const on = item.href === mobileActive;
            return (
              <li key={item.href} className="min-w-0">
                <Link href={item.href} prefetch={true} aria-current={on ? 'page' : undefined}
                  className={clsx('workspace-control mobile-nav-item', on ? 'text-forest' : 'text-subtle')}>
                  <span className="relative isolate grid h-7 w-11 shrink-0 place-items-center">
                    {on && <motion.span aria-hidden layoutId={reduce ? undefined : 'mobile-nav-active'}
                      transition={{ duration: reduce ? 0 : 0.2 }} className="absolute inset-0 -z-10 rounded-lg bg-mist-soft" />}
                    <MobileNavIcon icon={Icon} active={on} />
                  </span>
                  <span className="mobile-nav-label">{item.label}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0">
            <button type="button" onClick={() => sheet.current?.showModal()} aria-haspopup="dialog" aria-controls="more-sheet"
              className={clsx('workspace-control mobile-nav-item', mobileActive ? 'text-subtle' : 'text-forest')}>
              <span className="relative isolate grid h-7 w-11 shrink-0 place-items-center">
                {!mobileActive && <motion.span aria-hidden layoutId={reduce ? undefined : 'mobile-nav-active'}
                  transition={{ duration: reduce ? 0 : 0.2 }} className="absolute inset-0 -z-10 rounded-lg bg-mist-soft" />}
                <Menu className="size-5" aria-hidden />
              </span>
              <span className="mobile-nav-label">{t('Ещё')}</span>
            </button>
          </li>
        </ul>
      </nav>

      <MobileSheet dialog={sheet} groups={additional.filter((group) => group.items.length)} footer={footer} pathname={pathname} language={language} />
    </div>
  );
}
