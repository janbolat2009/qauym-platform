import { getActor, getSession } from '@/server/auth/session';
import { BANK_KINDS, templateWorkbook, type BankKind } from '@/server/domain/banks';
import { can } from '@/server/authz';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: RouteContext<'/api/ops/banks/[kind]/template'>) {
  const { kind } = await ctx.params;
  const s = await getSession();
  const actor = s.status === 'ok' ? await getActor() : null;
  if (!actor || !can(actor, 'ops.banks.manage')) return new Response('Нет доступа', { status: 403 });
  if (!BANK_KINDS.includes(kind as BankKind)) return new Response('Нет такого банка', { status: 404 });
  const buf = await templateWorkbook(kind as BankKind);
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="qauym-${kind}-template.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
