/** Applies pending migrations to the database in DATABASE_URL. Never loads test or demo data. */
import { createDatabase } from '../src/server/db/client';
import { runMigrations } from '../src/server/db/migrate';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required for database preparation.');
  const db = await createDatabase({ url });
  try {
    const applied = await runMigrations(db);
    console.log(applied.length ? 'Applied: ' + applied.join(', ') : 'Database is up to date.');

  } finally {
    await db.close();
  }
}

main().catch((error: unknown) => {
  console.error('Database preparation failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
});
