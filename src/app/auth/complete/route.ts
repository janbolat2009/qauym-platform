import { NextResponse } from 'next/server';
import { getAuthUser } from '@/server/auth/session';
import { completeSignIn } from '@/server/auth/complete';
import { env } from '@/server/env';

/** A valid Supabase session without a platform profile (e.g. an interrupted callback) finishes here. */
export async function GET() {
  const user = await getAuthUser();
  if (!user) return NextResponse.redirect(new URL('/login', env.appUrl));
  try {
    return NextResponse.redirect(new URL(await completeSignIn(user), env.appUrl));
  } catch (e) {
    console.error('[auth] completion failed', e instanceof Error ? e.message : e);
    return NextResponse.redirect(new URL('/login?error=server', env.appUrl));
  }
}
