import { timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { completeDiscordLogin } from '@/server/auth/login';
import { setSessionCookie } from '@/server/auth/session';
import { env } from '@/server/env';

export const dynamic = 'force-dynamic';

function sameState(a: string | undefined, b: string | null) {
  if (!a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const store = await cookies();
  const expected = store.get('qauym_oauth_state')?.value;
  store.delete({ name: 'qauym_oauth_state', path: '/api/auth/discord' });

  if (url.searchParams.get('error')) return Response.redirect(`${env.appUrl}/login?error=denied`, 303);
  if (!sameState(expected, url.searchParams.get('state'))) return Response.redirect(`${env.appUrl}/login?error=state`, 303);
  const code = url.searchParams.get('code');
  if (!code) return Response.redirect(`${env.appUrl}/login?error=denied`, 303);

  try {
    const { token, next } = await completeDiscordLogin(code);
    await setSessionCookie(token);
    return Response.redirect(`${env.appUrl}${next}`, 303);
  } catch (e) {
    // Never log tokens or codes; only the error class.
    console.error('[auth] discord callback failed:', (e as Error)?.name);
    return Response.redirect(`${env.appUrl}/login?error=provider`, 303);
  }
}
