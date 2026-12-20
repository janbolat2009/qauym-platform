import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  exchange: vi.fn(),
  complete: vi.fn(),
  signOut: vi.fn(),
  cookieGet: vi.fn(),
  cookieSet: vi.fn(),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: mocks.cookieGet, set: mocks.cookieSet }),
}));
vi.mock('@/server/supabase/server', () => ({
  supabaseServer: async () => ({ auth: { exchangeCodeForSession: mocks.exchange, signOut: mocks.signOut } }),
}));
vi.mock('@/server/auth/complete', () => ({ completeSignIn: mocks.complete }));
vi.mock('@/server/env', () => ({
  env: { appUrl: 'https://qauym-platform.vercel.app' },
  supabaseConfigured: () => true,
}));

import { GET } from '@/app/auth/callback/route';

const flowId = '1234567890abcdef';
const user = { id: 'google-auth-user', identities: [{ provider: 'google', identity_data: { email_verified: true } }] };
const request = (query: string) => new NextRequest('https://qauym-platform.vercel.app/auth/callback?' + query);

describe('OAuth callback', () => {
  beforeEach(() => {
    mocks.exchange.mockResolvedValue({ data: { user, session: { provider_token: 'google-token' } }, error: null });
    mocks.complete.mockResolvedValue('/onboarding');
  });
  afterEach(() => { vi.resetAllMocks(); });

  it('exchanges the Google PKCE code and provisions the verified user without treating a Google token as Discord', async () => {
    const response = await GET(request('code=one-time-code&sb_flow_id=' + flowId));
    expect(mocks.exchange).toHaveBeenCalledWith('one-time-code', { flowId });
    expect(mocks.complete).toHaveBeenCalledWith(user, null);
    expect(response.headers.get('location')).toBe('https://qauym-platform.vercel.app/onboarding');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  it('directs a Google-first account to Discord linking when required', async () => {
    mocks.complete.mockResolvedValue('/join');
    const response = await GET(request('code=google-code&sb_flow_id=' + flowId));
    expect(response.headers.get('location')).toBe('https://qauym-platform.vercel.app/join');
  });

  it('handles cancellation and refuses a supplied external redirect', async () => {
    const response = await GET(request('error=access_denied&next=https://example.test'));
    expect(response.headers.get('location')).toBe('https://qauym-platform.vercel.app/login?error=denied');
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('keeps failed exchanges out of provisioning', async () => {
    mocks.exchange.mockResolvedValue({ data: { user: null }, error: new Error('Expired code') });
    const response = await GET(request('code=expired'));
    expect(response.headers.get('location')).toBe('https://qauym-platform.vercel.app/login?error=state');
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('rejects a linked Discord callback that returns a different Supabase account', async () => {
    mocks.cookieGet.mockReturnValue({ value: 'link:another-account' });
    const response = await GET(request('code=link-code&sb_flow_id=' + flowId));
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe('https://qauym-platform.vercel.app/login?error=state');
  });
});
