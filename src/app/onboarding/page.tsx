import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthFrame } from '@/components/auth-frame';
import { requireActor } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { OnboardingForm } from './form';
import { cookies } from 'next/headers';
import { languageOf } from '@/lib/interface-language';

export const metadata: Metadata = { title: 'Добро пожаловать' };

export default async function OnboardingPage() {
  const actor = await requireActor({ allowNotOnboarded: true });
  const language=languageOf((await cookies()).get('kaum_language')?.value);
  if (actor.onboarded) redirect('/app');
  const [p] = await (await getDb()).query(`select goal from profiles where id=$1`, [actor.id]);
  return (
    <AuthFrame title={language==='en'?'Welcome to QAUYM':language==='kz'?'QAUYM-ға қош келдіңіз':'Добро пожаловать в QAUYM'}>
      <OnboardingForm name={actor.displayName} tracks={actor.examTracks} goal={p?.goal ?? ''} language={language}/>
    </AuthFrame>
  );
}
