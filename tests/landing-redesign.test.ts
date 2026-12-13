import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LandingContent } from '../src/components/landing-content';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement('a', { href, ...props }, children),
}));

describe('landing redesign', () => {
  it.each(['ru', 'en', 'kz'] as const)('renders all sections in %s', (initialLanguage) => {
    const html = renderToStaticMarkup(createElement(LandingContent, {
      signedIn: false, initialLanguage, inviteUrl: 'https://discord.gg/example',
    }));
    for (const id of ['how', 'why', 'features', 'faq']) expect(html).toContain('id="' + id + '"');
    expect(html).toContain('href="/login"');
    expect(html).toContain('https://discord.gg/example');
    expect(html).toContain('role="region"');
    expect(html).toContain('75');
    expect(html).not.toMatch(/\b(?:SAT|IELTS|NUET|AP)\b/);
  });

  it('keeps the dashboard route for signed-in users and hides absent Discord links', () => {
    const html = renderToStaticMarkup(createElement(LandingContent, {
      signedIn: true, initialLanguage: 'en', inviteUrl: '',
    }));
    expect(html).toContain('href="/app"');
    expect(html).not.toContain('href="/login"');
    expect(html).not.toContain('href="https://discord.gg/');
  });
});
