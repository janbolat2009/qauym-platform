import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { authorizeUrl } from '@/server/auth/discord';
import { discordConfigured, env } from '@/server/env';

export const dynamic = 'force-dynamic';

/** Starts Discord OAuth with a one-time state stored in an httpOnly cookie (CSRF protection). */
export async function GET() {
  if (!discordConfigured()) {
    return Response.redirect(`${env.appUrl}/login?error=not_configured`, 303);
  }
  const state = randomBytes(24).toString('base64url');
  (await cookies()).set('qauym_oauth_state', state, {
    httpOnly: true,
    secure: env.appUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth/discord',
    maxAge: 600,
  });
  return Response.redirect(authorizeUrl(state), 303);
}
