import { createServer, type AddressInfo, type Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, serverlessDatabaseUrl } from '@/server/db/client';
import * as config from '@/server/integrations/telegram/config';
import { startTelegramRuntime } from '@/server/integrations/telegram/runtime';

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const message = (type: string, body: Buffer = Buffer.alloc(0)) => {
  const head = Buffer.alloc(5);
  head.write(type, 0);
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
};
const ready = message('Z', Buffer.from('I'));

/** Minimal Postgres that notices a query sent before the previous one is answered. Supavisor hangs on those. */
async function fakePooler() {
  const seen = { pipelined: false, queries: 0 };
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => {});
    let buffer = Buffer.alloc(0), started = false, answering = false;
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const offset = started ? 1 : 0;
        if (buffer.length < offset + 4) return;
        const size = buffer.readInt32BE(offset) + offset;
        if (buffer.length < size) return;
        const type = started ? String.fromCharCode(buffer[0]) : 'startup';
        buffer = buffer.subarray(size);
        if (type === 'startup') {
          started = true;
          socket.write(Buffer.concat([message('R', Buffer.alloc(4)), ready]));
          continue;
        }
        if (answering && type !== 'X') seen.pipelined = true;
        if (type === 'P') socket.write(message('1'));
        if (type === 'D') socket.write(Buffer.concat([message('t', Buffer.from([0, 1, 0, 0, 0, 25])), message('n')]));
        if (type === 'B') socket.write(message('2'));
        if (type === 'E') socket.write(message('C', Buffer.from('SELECT 0\0')));
        if (type === 'Q') socket.write(message('C', Buffer.from('SELECT 0\0')));
        if (type === 'S' || type === 'Q') {
          answering = true;
          seen.queries++;
          setTimeout(() => { answering = false; socket.write(ready); }, 10);
        }
      }
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    seen, url: `postgresql://u:p@127.0.0.1:${(server.address() as AddressInfo).port}/db`,
    close: () => { sockets.forEach((s) => s.destroy()); server.close(); },
  };
}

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

  it('never sends a query before the previous one on the connection is answered', async () => {
    const pooler = await fakePooler();
    const db = await createDatabase({ url: pooler.url, serverless: true });
    try {
      await Promise.all(Array.from({ length: 20 }, (_, i) => db.query('select $1::text', [`q${i}`])));
      expect(pooler.seen.queries).toBeGreaterThanOrEqual(20);
      expect(pooler.seen.pipelined).toBe(false);
    } finally {
      await db.close();
      pooler.close();
    }
  }, 15_000);

  it('does not start the background timer on Vercel', () => {
    vi.spyOn(config, 'telegramEnabled').mockReturnValue(true);
    const timer = vi.spyOn(globalThis, 'setInterval');
    vi.stubEnv('VERCEL', '1');
    startTelegramRuntime();
    expect(timer).not.toHaveBeenCalled();
  });
});
