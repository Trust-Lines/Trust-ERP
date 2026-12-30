import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { logAudit } from '@/lib/audit/log';

/** New stock batch ("STOCK-TR-06"). */
export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireTrustStock('edit');
  if (deny) return deny;
  const body = await req.json().catch(() => ({})) as { code?: unknown };
  const code = String(body.code ?? '').trim().slice(0, 60);
  if (!code) return NextResponse.json({ error: 'Stock code is required' }, { status: 400 });
  const { data: dup } = await admin.from('trust_stock_groups').select('id').ilike('code', code).is('deleted_at', null).limit(1);
  if (dup?.length) return NextResponse.json({ error: 'This stock code already exists' }, { status: 409 });
  const { data, error } = await admin.from('trust_stock_groups').insert({ code }).select('id, code').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'trust_stock.group_created', resource: code });
  return NextResponse.json({ stock: data });
}
