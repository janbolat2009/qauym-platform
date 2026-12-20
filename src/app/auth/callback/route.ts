import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/server/supabase/server';
import { completeSignIn } from '@/server/auth/complete';
import { env } from '@/server/env';

/** OAuth / magic-link return point: exchanges the one-time code for a Supabase session (PKCE). */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const to = (path: string) => NextResponse.redirect(new URL(path, env.appUrl));
  const providerError = url.searchParams.get('error');
  if (providerError) {
    return to(`/login?error=${providerError === 'access_denied' ? 'denied' : 'provider'}`);
  }
  const code = url.searchParams.get('code');
  if (!code) return to('/login?error=state');
  try {
    const sb = await supabaseServer();
    const { data, error } = await sb.auth.exchangeCodeForSession(code);
    if (error || !data.user) return to('/login?error=state');
    const next = await completeSignIn(data.user, data.session?.provider_token);
    return to(next);
  } catch (e) {
    console.error('[auth] callback failed', e instanceof Error ? e.message : e);
    return to('/login?error=server');
  }
}
