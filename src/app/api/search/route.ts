import { NextResponse, type NextRequest } from 'next/server';
import { getActor } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { searchInternal } from '@/server/domain/search';

/** Quick search for the command palette. Same access rules as the pages; nothing for anonymous visitors. */
export async function GET(req: NextRequest) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const term = req.nextUrl.searchParams.get('q') ?? '';
  const results = await searchInternal(await getDb(), actor, term, 4);
  return NextResponse.json({ results }, { headers: { 'cache-control': 'private, no-store' } });
}
