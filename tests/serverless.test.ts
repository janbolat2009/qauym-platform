import { afterEach, describe, expect, it, vi } from 'vitest';
import { serverlessDatabaseUrl } from '@/server/db/client';
import * as config from '@/server/integrations/telegram/config';
import { startTelegramRuntime } from '@/server/integrations/telegram/runtime';

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

/** Vercel freezes instances between requests: whatever they hold open stays occupied (pool of 15). */
describe('serverless hosting', () => {
  it('uses the Supabase transaction pooler so a frozen instance does not keep a connection', () => {
    const session = 'postgresql://qauym_app.ref:p%40ss@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require';
    expect(serverlessDatabaseUrl(session)).toBe(session.replace(':5432/', ':6543/'));
    expect(serverlessDatabaseUrl(session.replace(':5432', ''))).toContain('pooler.supabase.com:6543/');
  });

  it('leaves other databases and an explicit transaction pooler alone', () => {
    for (const url of [
      'postgresql://u:p@aws-0-eu-central-1.pooler.supabase.com:6543/postgres',
      'postgresql://u:p@postgres.railway.internal:5432/railway',
      'postgresql://u:p@db.ref.supabase.co:5432/postgres',
      'not a url',
    ]) expect(serverlessDatabaseUrl(url)).toBe(url);
  });

  it('does not start the background timer on Vercel', () => {
    vi.spyOn(config, 'telegramEnabled').mockReturnValue(true);
    const timer = vi.spyOn(globalThis, 'setInterval');
    vi.stubEnv('VERCEL', '1');
    startTelegramRuntime();
    expect(timer).not.toHaveBeenCalled();
  });
});
