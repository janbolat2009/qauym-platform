import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { authorizeUrl } from '@/server/auth/discord';
import { discordConfigured, env } from '@/server/env';
import { getSession } from '@/server/auth/session';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/** Starts Discord OAuth with a one-time state stored in an httpOnly cookie (CSRF protection). */
export async function GET(req:NextRequest) {
  if (!discordConfigured()) {
    return Response.redirect(`${env.appUrl}/login?error=not_configured`, 303);
  }
  const state = randomBytes(24).toString('base64url');
  const link=req.nextUrl.searchParams.get('link')==='1';
  const session=link?await getSession():null;
  if(link&&session?.status!=='ok')return Response.redirect(env.appUrl+'/login',303);
  (await cookies()).set('qauym_oauth_state', JSON.stringify({state,session:session?.status==='ok'?session.sessionId:null}), {
    httpOnly: true,
    secure: env.appUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/discord',
    maxAge: 600,
  });
  return Response.redirect(authorizeUrl(state), 303);
}
