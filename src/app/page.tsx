import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LandingContent } from '@/components/landing-content';
import { env } from '@/server/env';
import { getSession } from '@/server/auth/session';

export const metadata: Metadata = {
  title: { absolute: 'QAUYM - Study Pod' },
  description: 'Подготовка к экзаменам вместе с учебной группой и ментором.',
  openGraph: {
    type: 'website',
    locale: 'ru_KZ',
    siteName: 'QAUYM',
    title: 'QAUYM - Study Pod',
    description: 'Готовься к экзаменам вместе с группой и ментором.',
  },
};

export default async function LandingPage() {
  const session = await getSession();
  const lang = (await cookies()).get('kaum_language')?.value;
  return <LandingContent signedIn={session.status === 'ok'} inviteUrl={env.inviteUrl} initialLanguage={lang === 'en' || lang === 'kz' ? lang : 'ru'} />;
}
