'use client';

import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { translate, type Language } from '@/lib/interface-language';

const KEY = 'qauym.theme';
const listeners = new Set<() => void>();

type Theme = 'light' | 'dark';

function readTheme(): Theme {
  try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener); };
}
function applyTheme(theme: Theme) {
  const root = document.documentElement;
  // colours ease across the whole page for a moment, then the class is removed so normal hover timings return
  root.classList.add('theme-anim');
  if (theme === 'dark') root.dataset.theme = 'dark'; else delete root.dataset.theme;
  try { localStorage.setItem(KEY, theme); } catch { /* private mode: the choice just lasts until reload */ }
  listeners.forEach((listener) => listener());
  window.setTimeout(() => root.classList.remove('theme-anim'), 460);
}

/** Sun ↔ moon switch. The knob position comes from CSS (html[data-theme]), so it never slides on page load. */
export function ThemeToggle({ language, className }: { language: Language; className?: string }) {
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'light' as Theme);
  const dark = theme === 'dark';
  const label = translate(language, 'Тёмная тема');
  return (
    <button type="button" role="switch" aria-checked={dark} aria-label={label} title={label}
      onClick={() => applyTheme(dark ? 'light' : 'dark')} className={`theme-switch ${className ?? ''}`}>
      <span className="theme-stars" aria-hidden><i /><i /><i /></span>
      <span className="theme-knob" aria-hidden>
        <Sun className="theme-sun size-4" strokeWidth={2.2} />
        <Moon className="theme-moon size-4" strokeWidth={2.2} />
      </span>
    </button>
  );
}
