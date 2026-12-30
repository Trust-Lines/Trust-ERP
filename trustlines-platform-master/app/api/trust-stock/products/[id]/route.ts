import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { partPatchToColumns } from '@/lib/trustStock/model';
import type { StockPart } from '@/components/platform/trust-stock/types';
import { logAudit } from '@/lib/audit/log';

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireTrustStock('edit');
  if (deny) return deny;
  const { id } = await params;
  const cols = partPatchToColumns(await req.json().catch(() => ({})) as Partial<StockPart>);
  if ('error' in cols) return NextResponse.json({ error: cols.error }, { status: 400 });
  if (!Object.keys(cols.update).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
  const { data, error } = await admin.from('trust_stock_products').update({ ...cols.update, updated_at: new Date().toISOString() })
    .eq('id', id).is('deleted_at', null).select('item_code').maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Product not found' }, { status: 404 });
  await logAudit({ actorId: user.id, action: 'trust_stock.product_updated', resource: data.item_code, newValue: { fields: Object.keys(cols.update) } });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireTrustStock('delete');
  if (deny) return deny;
  const { id } = await params;
  // A product already taken / reserved for a project stays (GM 2026-12-30).
  const { count: used } = await admin.from('trust_stock_usages').select('id', { count: 'exact', head: true }).eq('product_id', id).is('deleted_at', null);
  if (used) return NextResponse.json({ error: 'This product is already used in a project and can\u2019t be deleted' }, { status: 409 });
  const now = new Date().toISOString();
  const { data, error } = await admin.from('trust_stock_products').update({ deleted_at: now, updated_at: now }).eq('id', id).is('deleted_at', null).select('item_code').maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Product not found' }, { status: 404 });
  await logAudit({ actorId: user.id, action: 'trust_stock.product_deleted', resource: data.item_code });
  return NextResponse.json({ ok: true });
}
