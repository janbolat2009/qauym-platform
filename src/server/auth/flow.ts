import 'server-only';
import { env } from '../env';

export const AUTH_CALLBACK = '/auth/callback';
export const authCallbackUrl = () => new URL(AUTH_CALLBACK, env.appUrl).href;

export function isFlowId(value: string | null | undefined): value is string {
  return Boolean(value && /^[a-zA-Z0-9_-]{8,64}$/.test(value));
}

export const flowCookieName = (flowId: string) => `qauym_oauth_${flowId}`;
export const flowCookieOptions = () => ({
  path: AUTH_CALLBACK,
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: new URL(env.appUrl).protocol === 'https:',
  maxAge: 600,
});
