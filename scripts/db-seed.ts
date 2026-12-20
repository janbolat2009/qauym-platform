/**
 * Loads the test fixture (fictional people, original example questions) into the LOCAL PGlite database
 * for browser checks. It refuses any server database: fictional records never reach staging or production.
 */
import { createDatabase } from '../src/server/db/client';
import { ensureTestSeed } from '../tests/fixtures/seed';

async function main() {
  if (process.env.DATABASE_URL || process.env.VERCEL) {
    console.error('Refusing to seed: DATABASE_URL is set. The test fixture loads only into the local PGlite database.');
    process.exit(1);
  }
  const db = await createDatabase({ pgliteDir: process.env.PGLITE_DATA_DIR || './.pglite' });
  try {
    const seeded = await ensureTestSeed(db);
    console.log(seeded ? 'Test fixture loaded into local PGlite.' : 'Test fixture already present — nothing to do.');
  } finally {
    await db.close();
  }
}

main().catch((e) => {
  console.error('Seeding failed:', (e as Error).message);
  process.exit(1);
});
