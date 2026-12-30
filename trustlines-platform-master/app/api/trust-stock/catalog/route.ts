import { NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';

export const dynamic = 'force-dynamic';

/**
 * Product suggestions for a new PF: T-ERP's own stock products, deleted ones left out (GM
 * 2026-12-30). The newest entry per item code wins; prices only with "Stock prices".
 */
export async function GET() {
  const { admin, can, deny } = await requireTrustStock();
  if (deny) return deny;
  const { data, error } = await admin.from('trust_stock_products')
    .select('item_code, description, dimensions, category, unit_price, currency, created_at')
    .is('deleted_at', null).order('created_at', { ascending: false }).limit(5000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const seen = new Set<string>();
  const out = [];
  for (const r of (data ?? []) as Record<string, string | number | null>[]) {
    const key = String(r.item_code ?? '').trim().toUpperCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      itemCode: String(r.item_code).trim(), description: r.description ?? '', dimensions: r.dimensions ?? null, category: r.category ?? null,
      unitPrice: can.prices && r.unit_price != null ? Number(r.unit_price) : null, currency: r.currency ?? 'USD',
    });
  }
  return NextResponse.json(out);
}
