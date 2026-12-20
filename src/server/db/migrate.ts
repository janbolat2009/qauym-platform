import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Database } from './client';

export function migrationsDir(): string {
  return path.join(process.cwd(), 'db', 'migrations');
}

/** Apply pending migrations and record them together, even across concurrent deploys. */
export function runMigrations(db: Database, dir = migrationsDir()): Promise<string[]> {
  const files = readdirSync(dir).filter((name) => name.endsWith('.sql')).sort();
  return db.tx(async (q) => {
    if (db.kind === 'postgres') {
      await q.query("set local lock_timeout = '20s'");
      await q.query("select pg_advisory_xact_lock(hashtext('qauym'), hashtext('migrations'))");
    }

    await q.exec(`
      create schema if not exists qauym_meta;
      create table if not exists qauym_meta.applied_migrations (
        name text primary key,
        applied_at timestamptz not null default now()
      );`);
    const done = new Set((await q.query<{ name: string }>('select name from qauym_meta.applied_migrations')).map((row) => row.name));
    const pending = files.filter((name) => !done.has(name));

    for (const name of pending) {
      await q.exec(readFileSync(path.join(dir, name), 'utf8'));
      await q.query('insert into qauym_meta.applied_migrations(name) values ($1)', [name]);
    }

    return pending;
  });
}
