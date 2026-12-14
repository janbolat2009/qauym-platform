/** Runs in the Railway pre-deploy container, on the dedicated web database. */
import { createDatabase } from '../src/server/db/client';
import { runMigrations } from '../src/server/db/migrate';
import { ensureDemoSeed } from '../src/server/db/seed';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required for database preparation.');
  const db = await createDatabase({ url });
  try {
    const applied = await runMigrations(db);
    console.log(applied.length ? 'Applied: ' + applied.join(', ') : 'Database is up to date.');

    // A real-user database is never populated with fictional records.
    // Demo seeding is opt-in even when the application is in demo mode.
    if (process.env.DEMO_MODE === 'true' && process.env.QAUYM_SEED_DEMO === 'true') {
      const [real] = await db.query('select 1 from profiles where not is_demo limit 1');
      if (real) {
        console.log('Demo seeding skipped: real profiles exist.');
      } else {
        const seeded = await ensureDemoSeed(db);
        console.log(seeded ? 'Demo data loaded.' : 'Demo data already present.');
      }
    }
  } finally {
    await db.close();
  }
}

main().catch((error: unknown) => {
  console.error('Database preparation failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
});
