import { getActor, getSession } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { BANK_KINDS, exportBank, type BankKind } from '@/server/domain/banks';
import { can } from '@/server/authz';
import { kzDayKey } from '@/lib/time';

export const dynamic = 'force-dynamic';

/** Export with formula-injection protection (text cells starting with = + - @ are prefixed). Audited. */
export async function GET(_req: Request, ctx: RouteContext<'/api/ops/banks/[kind]/export'>) {
  const { kind } = await ctx.params;
  const s = await getSession();
  const actor = s.status === 'ok' ? await getActor() : null;
  if (!actor || !can(actor, 'ops.banks.manage')) return new Response('Нет доступа', { status: 403 });
  if (!BANK_KINDS.includes(kind as BankKind)) return new Response('Нет такого банка', { status: 404 });
  const db = await getDb();
  const buf = await db.tx((q) => exportBank(q, actor, kind as BankKind));
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="qauym-${kind}-${kzDayKey()}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
