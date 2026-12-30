import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock, supplierFromLabel } from '@/lib/trustStock/guard';
import { itemFromRow, itemPatchToColumns } from '@/lib/trustStock/model';
import { logAudit } from '@/lib/audit/log';

/** A new PF line in a stock batch (by stock id, or by code — the batch is made when missing). */
export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireTrustStock();
  if (deny) return deny;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  let groupId = typeof body.stockId === 'string' ? body.stockId : null;
  if (!groupId && typeof body.stockCode === 'string' && body.stockCode.trim()) {
    const code = body.stockCode.trim().slice(0, 60);
    const { data: g } = await admin.from('trust_stock_groups').select('id').ilike('code', code).is('deleted_at', null).limit(1).maybeSingle();
    groupId = g?.id ?? null;
    if (!groupId) {
      const { data: made, error } = await admin.from('trust_stock_groups').insert({ code }).select('id').single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      groupId = made.id;
    }
  }
  if (!groupId) return NextResponse.json({ error: 'Stock is required' }, { status: 400 });
  const cols = itemPatchToColumns((body.item ?? {}) as Record<string, unknown>);
  if ('error' in cols) return NextResponse.json({ error: cols.error }, { status: 400 });
  const item = (body.item ?? {}) as { vendor?: string };
  const row = {
    ...cols.update, group_id: groupId,
    ...(item.vendor ? { vendor_label: String(item.vendor).slice(0, 200), vendor_id: await supplierFromLabel(admin, item.vendor) } : {}),
  };
  const { data, error } = await admin.from('trust_stock_items').insert(row).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'trust_stock.item_created', resource: (data.pf_code as string) ?? 'stock line' });
  return NextResponse.json({ item: itemFromRow(data), stockId: groupId });
}
