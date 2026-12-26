import 'server-only';
import postgres from 'postgres';
import { env } from '../env';
import { runMigrations } from './migrate';

/** Untyped database row; domain functions narrow it where it matters. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = any;

export interface Queryable {
  query<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
}

interface Transaction extends Queryable {
  exec(sql: string): Promise<void>;
}

export interface Database extends Transaction {
  /** One transaction. Domain code receives the transaction-bound Queryable. */
  tx<T>(fn: (q: Transaction) => Promise<T>): Promise<T>;
  /**
   * Run with Row Level Security enforced for `userId`: switches to the
   * non-privileged `qauym_user` role inside a transaction.
   */
  asUser<T>(userId: string, fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  kind: 'pglite' | 'postgres';
}

const RLS_PRELUDE = 'set local role qauym_user';

/**
 * Runs `fn` inside the CURRENT transaction as the non-privileged `qauym_user` role with
 * `app.user_id` set, so Row Level Security re-checks every statement for this profile.
 * The role is reset afterwards, so audit/notification writes after it run as the owner again.
 */
export async function withRls<T>(q: Queryable, userId: string, fn: () => Promise<T>): Promise<T> {
  await q.query(RLS_PRELUDE);
  await q.query("select set_config('app.user_id', $1, true)", [userId]);
  // On error the transaction is aborted and rolled back by the caller; the role ends with it.
  const result = await fn();
  await q.query('reset role');
  return result;
}

async function createPglite(dataDir?: string): Promise<Database> {
  const { PGlite } = await import('@electric-sql/pglite');
  const identity = (v: string) => v;
  const pg = new PGlite({
    ...(dataDir && dataDir !== 'memory' ? { dataDir } : {}),
    parsers: { 1082: identity, 20: (v: string) => Number(v), 1700: (v: string) => Number(v) },
  });
  await pg.waitReady;
  const wrap = (q: {
    query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
    exec: (sql: string) => Promise<unknown>;
  }): Transaction => ({
    query: async <T,>(text: string, params?: unknown[]) => (await q.query(text, params)).rows as T[],
    exec: async (sql) => { await q.exec(sql); },
  });
  const base = wrap(pg);
  const db: Database = {
    kind: 'pglite',
    query: base.query,
    tx: (fn) => pg.transaction((tx) => fn(wrap(tx))),
    asUser: (userId, fn) =>
      pg.transaction(async (tx) => {
        await tx.query(RLS_PRELUDE);
        await tx.query("select set_config('app.user_id', $1, true)", [userId]);
        return fn(wrap(tx));
      }),
    exec: base.exec,
    close: () => pg.close(),
  };
  await runMigrations(db);
  await pg.exec('set search_path = qauym, public');
  return db;
}

function createPostgres(url: string, serverless = false): Database {
  const sql = postgres(url, {
    prepare: false, // compatible with transaction poolers (Supabase Supavisor :6543)
    max: Number(process.env.DB_POOL_MAX || 3),
    idle_timeout: 20,
    // Supavisor in transaction mode hangs when a query is sent before the previous one is answered.
    ...(serverless ? { max_pipeline: 1 } : {}),
    connect_timeout: 10,
    connection: { search_path: 'qauym,public', application_name: 'qauym-platform' },
    types: {
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
      bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
      numeric: { to: 1700, from: [1700], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
      // Callers pass JSON already serialized (JSON.stringify) for `$n::jsonb`, as PGlite expects.
      // The default serializer would encode it again into a JSON string scalar.
      json: {
        to: 114, from: [114, 3802],
        serialize: (x: unknown) => (typeof x === 'string' ? x : JSON.stringify(x)),
        parse: (x: string) => JSON.parse(x),
      },
    },
    onnotice: () => {},
  });
  type Unsafe = { unsafe: (t: string, p?: unknown[]) => Promise<unknown> };
  const wrap = (s: Unsafe): Transaction => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    query: async <T,>(text: string, params?: unknown[]) => (await s.unsafe(text, (params ?? []) as any[])) as T[],
    exec: async (text) => { await s.unsafe(text); },
  });
  const base = wrap(sql as unknown as Unsafe);
  return {
    kind: 'postgres',
    query: base.query,
    tx: (fn) => sql.begin((t) => fn(wrap(t as unknown as Unsafe))) as unknown as Promise<never>,
    asUser: (userId, fn) =>
      sql.begin(async (t) => {
        const tt = t as unknown as Unsafe;
        await tt.unsafe('set local search_path = qauym, public');
        await tt.unsafe(RLS_PRELUDE);
        await tt.unsafe("select set_config('app.user_id', $1, true)", [userId]);
        return fn(wrap(tt));
      }) as unknown as Promise<never>,
    exec: base.exec,
    close: () => sql.end({ timeout: 5 }),
  };
}

/**
 * Vercel freezes instances between requests, and a frozen instance keeps its connections. In session
 * mode five of them occupy the whole Supabase pool, so requests use the transaction pooler on the same
 * host: a connection is taken only for the duration of a query or transaction. Migrations keep the original URL.
 */
export const serverlessDatabaseUrl = (url: string) =>
  url.replace(/(\.pooler\.supabase\.com)(?::5432)?(?=[/?]|$)/, '$1:6543');

const g = globalThis as unknown as { __qauymDb?: Promise<Database> };

export async function createDatabase(opts: { url?: string; pgliteDir?: string; serverless?: boolean } = {}): Promise<Database> {
  if (opts.url) return createPostgres(opts.serverless ? serverlessDatabaseUrl(opts.url) : opts.url, opts.serverless);
  return createPglite(opts.pgliteDir);
}

/** Process-wide database. Postgres when DATABASE_URL is set, otherwise embedded PGlite. */
export function getDb(): Promise<Database> {
  if (!g.__qauymDb) {
    g.__qauymDb = (async () => {
      if (env.databaseUrl) return createDatabase({ url: env.databaseUrl, serverless: Boolean(process.env.VERCEL) });
      // Hosted deployments always use the real database. PGlite is for local development only.
      if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
        throw new Error('DATABASE_URL is required in production');
      }
      return createPglite(env.pgliteDir ?? './.pglite');
    })();
    g.__qauymDb.catch(() => {
      g.__qauymDb = undefined;
    });
  }
  return g.__qauymDb;
}
