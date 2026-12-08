import { createDatabase, type Database } from '@/server/db/client';
import { ensureDemoSeed } from '@/server/db/seed';
import { loadActor, type Actor } from '@/server/authz';

/** Fresh in-memory PGlite with migrations + synthetic demo seed. */
export async function seededDb(): Promise<Database> {
  const db = await createDatabase({ pgliteDir: 'memory' });
  await ensureDemoSeed(db);
  return db;
}

export async function actor(db: Database, displayName: string): Promise<Actor> {
  const [p] = await db.query(`select id from profiles where display_name = $1`, [displayName]);
  if (!p) throw new Error(`no profile ${displayName}`);
  return (await loadActor(db, p.id))!;
}

export async function newUser(db: Database, name: string, tracks: string[] = ['SAT']): Promise<Actor> {
  const [p] = await db.query(
    `insert into profiles (display_name, is_demo, exam_tracks, onboarded_at) values ($1, true, $2, now()) returning id`,
    [name, tracks]);
  return (await loadActor(db, p.id))!;
}

export async function podId(db: Database, exam: string, number: number): Promise<string> {
  const [p] = await db.query(`select id from pods where exam=$1 and number=$2`, [exam, number]);
  return p.id;
}

export async function expectCode(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e) {
    const c = (e as { code?: string }).code;
    if (c === code) return;
    throw new Error(`expected ${code}, got ${c ?? (e as Error).message}`);
  }
  throw new Error(`expected ${code}, but resolved`);
}
