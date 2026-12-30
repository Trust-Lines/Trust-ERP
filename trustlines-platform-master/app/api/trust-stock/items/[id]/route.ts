import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock, supplierFromLabel } from '@/lib/trustStock/guard';
import { itemFromRow, itemPatchToColumns } from '@/lib/trustStock/model';
import { logAudit } from '@/lib/audit/log';

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireTrustStock();
  if (deny) return deny;
  const { id } = await params;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const cols = itemPatchToColumns(body);
  if ('error' in cols) return NextResponse.json({ error: cols.error }, { status: 400 });
  const update: Record<string, unknown> = { ...cols.update };
  if ('vendor' in body) {
    const v = body.vendor == null ? '' : String(body.vendor).trim().slice(0, 200);
    update.vendor_label = v || null;
    update.vendor_id = await supplierFromLabel(admin, v);
  }
  if (!Object.keys(update).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
  update.updated_at = new Date().toISOString();
  const { data, error } = await admin.from('trust_stock_items').update(update).eq('id', id).is('deleted_at', null).select('*').maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Stock line not found' }, { status: 404 });
  await logAudit({ actorId: user.id, action: 'trust_stock.item_updated', resource: (data.pf_code as string) ?? id, newValue: { fields: Object.keys(update) } });
  return NextResponse.json({ item: itemFromRow(data) });
}

/** Archive (deleted_at) — kept in the database, like every other board row. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireTrustStock();
  if (deny) return deny;
  const { id } = await params;
  const now = new Date().toISOString();
  const { data, error } = await admin.from('trust_stock_items').update({ deleted_at: now, updated_at: now }).eq('id', id).is('deleted_at', null).select('pf_code').maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Stock line not found' }, { status: 404 });
  await logAudit({ actorId: user.id, action: 'trust_stock.item_deleted', resource: (data.pf_code as string) ?? id });
  return NextResponse.json({ ok: true });
}
