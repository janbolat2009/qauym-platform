import type { Metadata } from 'next';
import { after } from 'next/server';
import { cookies } from 'next/headers';
import { requireActor } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { buildNav, FOOTER_NAV, mobileNav } from '@/server/nav';
import { roleLabels, workspaces } from '@/server/authz';
import { AppShell } from '@/components/shell';
import { maybeRunMaintenance } from '@/server/maintenance';
import { languageOf, translate } from '@/lib/interface-language';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: LayoutProps<'/app'>) {
  const actor = await requireActor();
  const lang = languageOf((await cookies()).get('kaum_language')?.value);
  const t = (value: string) => translate(lang, value);
  const db = await getDb();
  const mobileLabel = (label: string) => {
    if (label !== 'Программы') return t(label);
    if (lang === 'en') return 'Programs';
    return lang === 'kz' ? 'Бағдар­ламалар' : 'Про­граммы';
  };
  // No long-running worker: due reminders are processed after responses and by cron.
  after(maybeRunMaintenance);
  const [[{ n }], recent] = await Promise.all([
    db.query<{ n: number }>(`select count(*)::int as n from notifications where user_id=$1 and read_at is null`, [actor.id]),
    db.query<{ id: string; title: string; body: string; link: string | null; created_at: string; read: boolean }>(
      `select id, title, body, link, created_at::text, read_at is not null as read
         from notifications where user_id=$1 order by created_at desc limit 8`, [actor.id]),
  ]);
  const roles = roleLabels(actor);
  return (
    <AppShell
      groups={buildNav(actor).map((g) => ({ ...g, label: t(g.label), items: g.items.map((i) => ({ ...i, label: t(i.label) })) }))}
      footer={FOOTER_NAV.map((i) => ({ ...i, label: t(i.label) }))}
      mobile={mobileNav(actor).map((i) => ({ ...i, label: mobileLabel(i.label) }))}
      unread={n}
      notifications={recent}
      workspaces={workspaces(actor).map((workspace) => ({ ...workspace, label: t(workspace.label), hint: t(workspace.hint) }))}
      user={{ name: actor.displayName, avatarUrl: actor.avatarUrl, roles: roles.length ? roles : ['Участник'] }}
      language={lang}>
      {children}
    </AppShell>
  );
}
