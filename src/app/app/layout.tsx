import type { Metadata } from 'next';
import { after } from 'next/server';
import { requireActor } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { buildNav, FOOTER_NAV, MOBILE_NAV } from '@/server/nav';
import { ORG_ROLE_LABELS } from '@/server/authz';
import { AppShell } from '@/components/shell';
import { maybeRunMaintenance } from '@/server/maintenance';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: LayoutProps<'/app'>) {
  const actor = await requireActor();
  const db = await getDb();
  // No long-running worker: due reminders and expired duels are processed after responses and by cron.
  after(maybeRunMaintenance);
  const [{ n }] = await db.query(`select count(*)::int as n from notifications where user_id=$1 and read_at is null`, [actor.id]);
  const roleLabel = actor.orgRoles.length
    ? actor.orgRoles.map((r) => ORG_ROLE_LABELS[r]).join(', ')
    : actor.mentorPodIds.length ? 'Ментор' : 'Участник';
  return (
    <AppShell groups={buildNav(actor)} footer={FOOTER_NAV} mobile={MOBILE_NAV} unread={n} isDemo={actor.isDemo}
      user={{ name: actor.displayName, avatarUrl: actor.avatarUrl, roleLabel }}>
      {children}
    </AppShell>
  );
}
