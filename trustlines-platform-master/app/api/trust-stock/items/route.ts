import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { logAudit } from '@/lib/audit/log';

/** Add Item on the board (Type cell panel): a new empty line of a type in a stock batch. */
export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireTrustStock('edit');
  if (deny) return deny;
  const body = await req.json().catch(() => ({})) as { projectId?: unknown; type?: unknown; customTypeCode?: unknown };
  const groupId = typeof body.projectId === 'string' ? body.projectId : '';
  const type = String(body.type ?? '').trim().slice(0, 60);
  if (!groupId || !type) return NextResponse.json({ error: 'Stock and type are required' }, { status: 400 });
  const { data: g } = await admin.from('trust_stock_groups').select('id, code').eq('id', groupId).is('deleted_at', null).maybeSingle();
  if (!g) return NextResponse.json({ error: 'Stock not found' }, { status: 404 });
  const { data, error } = await admin.from('trust_stock_items').insert({
    group_id: groupId, type, custom_type_code: typeof body.customTypeCode === 'string' ? body.customTypeCode.slice(0, 10) : null, status: 'NOT_ORDERED',
  }).select('id').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'trust_stock.item_created', resource: `${g.code} ${type}` });
  return NextResponse.json({ item: { id: data.id } });
}
