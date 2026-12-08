/**
 * Applies db/migrations/*.sql to the database in DATABASE_URL, each file exactly once.
 * Migrations only create objects; nothing is dropped or truncated.
 * Use a NEW, dedicated database for QAUYM. Run with the --yes flag after checking the printed host.
 */
import { createDatabase } from '../src/server/db/client';
import { runMigrations } from '../src/server/db/migrate';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set. Migrations run only against an explicitly configured database.');
    process.exit(1);
  }
  const host = (() => { try { return new URL(url).host; } catch { return '(unparsable URL)'; } })();
  if (!process.argv.includes('--yes')) {
    console.error(`Target: ${host}. Re-run with --yes to apply migrations to this database.`);
    process.exit(1);
  }
  const db = await createDatabase({ url });
  try {
    const applied = await runMigrations(db);
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
  } finally {
    await db.close();
  }
}

main().catch((e) => {
  console.error('Migration failed:', (e as Error).message);
  process.exit(1);
});
