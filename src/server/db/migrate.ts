import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Database } from './client';

export function migrationsDir(): string {
  return path.join(process.cwd(), 'db', 'migrations');
}

/** Applies db/migrations/*.sql in name order, each exactly once. */
export async function runMigrations(db: Database, dir = migrationsDir()): Promise<string[]> {
  await db.exec(`
    create schema if not exists qauym_meta;
    create table if not exists qauym_meta.applied_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    );`);
  const done = new Set(
    (await db.query<{ name: string }>('select name from qauym_meta.applied_migrations')).map((r) => r.name),
  );
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = readFileSync(path.join(dir, file), 'utf8');
    await db.exec(`begin;\n${sql}\n;insert into qauym_meta.applied_migrations(name) values ('${file.replace(/'/g, "''")}');\ncommit;`);
    applied.push(file);
  }
  return applied;
}
