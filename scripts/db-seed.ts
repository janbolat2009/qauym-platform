/**
 * Loads synthetic demo data (fictional people flagged is_demo, original example questions).
 * Refuses to run unless DEMO_MODE=true. Never touches real accounts or roles.
 */
import { createDatabase } from '../src/server/db/client';
import { ensureDemoSeed } from '../src/server/db/seed';

async function main() {
  if (process.env.DEMO_MODE !== 'true') {
    console.error('Refusing to seed: DEMO_MODE is not "true". Demo data must never be loaded into a production database.');
    process.exit(1);
  }
  const url = process.env.DATABASE_URL;
  const db = await createDatabase(url ? { url } : { pgliteDir: process.env.PGLITE_DATA_DIR || './.pglite' });
  try {
    const seeded = await ensureDemoSeed(db);
    console.log(seeded ? 'Demo data loaded.' : 'Demo data already present — nothing to do.');
  } finally {
    await db.close();
  }
}

main().catch((e) => {
  console.error('Seeding failed:', (e as Error).message);
  process.exit(1);
});
