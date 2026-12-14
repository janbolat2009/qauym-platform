import type { Metadata } from 'next';
import { after } from 'next/server';
import { requireActor } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { buildNav, FOOTER_NAV, mobileNav } from '@/server/nav';
import { platformRole, PLATFORM_ROLE_LABELS } from '@/server/authz';
import { AppShell } from '@/components/shell';
import { maybeRunMaintenance } from '@/server/maintenance';
import { cookies } from 'next/headers';
import { languageOf,translate } from '@/lib/interface-language';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: LayoutProps<'/app'>) {
  const actor = await requireActor();
  const lang=languageOf((await cookies()).get('kaum_language')?.value);
  const t=(value:string)=>translate(lang,value);
  const db = await getDb();
  // No long-running worker: due reminders and expired duels are processed after responses and by cron.
  after(maybeRunMaintenance);
  const [{ n }] = await db.query(`select count(*)::int as n from notifications where user_id=$1 and read_at is null`, [actor.id]);
  const roleLabel = PLATFORM_ROLE_LABELS[platformRole(actor)];
  return (
    <AppShell groups={buildNav(actor).map(g=>({...g,label:t(g.label),items:g.items.map(i=>({...i,label:t(i.label)}))}))} footer={FOOTER_NAV.map(i=>({...i,label:t(i.label)}))} mobile={mobileNav(actor).map(i=>({...i,label:t(i.label)}))} unread={n} isDemo={actor.isDemo}
      user={{ name: actor.displayName, avatarUrl: actor.avatarUrl, roleLabel:t(roleLabel) }} language={lang}>
      {children}
    </AppShell>
  );
}
