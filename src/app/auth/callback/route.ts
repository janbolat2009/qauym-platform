import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseConfigured, env } from '@/server/env';
import { supabaseServer } from '@/server/supabase/server';
import { completeSignIn } from '@/server/auth/complete';
import { flowCookieName, flowCookieOptions, isFlowId } from '@/server/auth/flow';
import { discordIdentity } from '@/server/auth/identity';

/** Returns from Supabase Auth with a one-time PKCE code. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const to = (path: string) => NextResponse.redirect(new URL(path, env.appUrl), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
  const flowId = url.searchParams.get('sb_flow_id');
  const store = await cookies();
  const cookie = isFlowId(flowId) ? flowCookieName(flowId) : null;
  const flow = cookie ? store.get(cookie)?.value : undefined;
  if (cookie && flow) store.set(cookie, '', { ...flowCookieOptions(), maxAge: 0 });
  const linking = flow?.startsWith('link:');
  const fail = (reason: string) => to(linking ? '/join?error=link' : `/login?error=${reason}`);
  const providerError = url.searchParams.get('error') || url.searchParams.get('error_code');
  if (providerError) return fail(providerError === 'access_denied' ? 'denied' : 'provider');

  const code = url.searchParams.get('code');
  if (!code || !supabaseConfigured()) return fail('state');
  try {
    const sb = await supabaseServer();
    const { data, error } = await sb.auth.exchangeCodeForSession(code, isFlowId(flowId) ? { flowId } : undefined);
    if (error || !data.user) return fail('state');
    if (linking && flow?.slice(5) !== data.user.id) {
      await sb.auth.signOut({ scope: 'local' });
      return to('/login?error=state');
    }
    if (linking && !discordIdentity(data.user)) return fail('provider');
    const discordToken = flow === 'discord' || linking ? data.session?.provider_token : null;
    return to(await completeSignIn(data.user, discordToken));
  } catch (error) {
    console.error('[auth] callback failed', error instanceof Error ? error.name : 'UnknownError');
    return fail('server');
  }
}
