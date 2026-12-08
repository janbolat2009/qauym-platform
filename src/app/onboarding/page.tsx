import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthFrame } from '@/components/auth-frame';
import { requireActor } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { OnboardingForm } from './form';

export const metadata: Metadata = { title: 'Добро пожаловать' };

export default async function OnboardingPage() {
  const actor = await requireActor({ allowNotOnboarded: true });
  if (actor.onboarded) redirect('/app');
  const [p] = await (await getDb()).query(`select goal from profiles where id=$1`, [actor.id]);
  return (
    <AuthFrame title="Добро пожаловать в QAUYM" lead="Пара деталей — и кабинет готов.">
      <OnboardingForm name={actor.displayName} tracks={actor.examTracks} goal={p?.goal ?? ''} />
    </AuthFrame>
  );
}
