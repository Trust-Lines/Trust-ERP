import { NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { boardItemFromRow, itemFromRow, partFromRow, stockSections, withoutPrices } from '@/lib/trustStock/model';

export const dynamic = 'force-dynamic';

/** The Trust Stock page: the board (sections), and stock batches / lines / products for Stock Contents. */
export async function GET() {
  const { admin, can, deny } = await requireTrustStock();
  if (deny) return deny;
  const [g, i, p, u] = await Promise.all([
    admin.from('trust_stock_groups').select('id, code, name').is('deleted_at', null).order('code').limit(1000),
    admin.from('trust_stock_items').select('*').is('deleted_at', null).order('created_at').limit(5000),
    admin.from('trust_stock_products').select('id, item_id, item_code, description, dimensions, quantity, received_quantity, target_quantity, reorder_pct, sort_order')
      .is('deleted_at', null).order('sort_order').limit(20000),
    admin.from('trust_stock_usages').select('product_id, kind, quantity, project_no, project_name').is('deleted_at', null).limit(50000),
  ]);
  const err = g.error ?? i.error ?? p.error ?? u.error;
  if (err) {
    const missing = /relation .* does not exist|Could not find the table/i.test(err.message);
    return NextResponse.json({ error: missing ? 'Trust Stock tables are not set up yet (migration 195)' : err.message }, { status: missing ? 503 : 500 });
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Row = any;
  // No "Stock prices" switch → the money never leaves the server (GM 2026-12-30).
  if (!can.prices) i.data = ((i.data ?? []) as Row[]).map(withoutPrices);
  const usesBy = new Map<string, Row[]>();
  for (const x of (u.data ?? []) as Row[]) usesBy.set(x.product_id, [...(usesBy.get(x.product_id) ?? []), x]);
  const parts: Record<string, ReturnType<typeof partFromRow>[]> = {};
  for (const x of (p.data ?? []) as Row[]) (parts[x.item_id] ??= []).push(partFromRow(x, usesBy.get(x.id) ?? []));
  const itemsBy = new Map<string, Row[]>();
  for (const x of (i.data ?? []) as Row[]) itemsBy.set(x.group_id, [...(itemsBy.get(x.group_id) ?? []), x]);
  const stocks = ((g.data ?? []) as Row[]).map(s => ({ id: s.id, code: s.code, items: (itemsBy.get(s.id) ?? []).map(itemFromRow) }));
  const supplierIds = [...new Set(((i.data ?? []) as Row[]).map(x => x.vendor_id).filter(Boolean))];
  const { data: sup } = supplierIds.length ? await admin.from('suppliers').select('id, code, name').in('id', supplierIds) : { data: [] };
  const supplierBy = new Map(((sup ?? []) as Row[]).map(s => [s.id, { code: s.code ?? null, name: s.name ?? null }]));
  const sections = stockSections((g.data ?? []) as Row[], ((i.data ?? []) as Row[]).map(x => boardItemFromRow(x, x.vendor_id ? supplierBy.get(x.vendor_id) ?? null : null)));
  return NextResponse.json({ stocks, parts, sections, can });
}
