import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { env } from '../env';

/**
 * Supabase client bound to the request cookies. It carries the user's own session (JWT),
 * so Auth and Storage policies apply to the signed-in person. No service-role key is used.
 */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(env.supabase.url, env.supabase.publishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Components cannot set cookies; src/proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

export interface AuthSettings { discord: boolean; google: boolean; email: boolean }

/** Which sign-in methods are switched on in the Supabase project (no fake buttons). */
export async function authSettings(): Promise<AuthSettings> {
  const none = { discord: false, google: false, email: false };
  if (!env.supabase.url || !env.supabase.publishableKey) return none;
  try {
    const res = await fetch(`${env.supabase.url}/auth/v1/settings`, {
      headers: { apikey: env.supabase.publishableKey },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return none;
    const j = (await res.json()) as { external?: Record<string, boolean> };
    return {
      discord: Boolean(j.external?.discord),
      google: Boolean(j.external?.google),
      // Magic links need a custom SMTP sender in Supabase; enabled explicitly once it is configured.
      email: Boolean(j.external?.email) && process.env.AUTH_EMAIL_ENABLED === 'true',
    };
  } catch {
    return none;
  }
}
