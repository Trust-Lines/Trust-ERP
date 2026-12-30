import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { partFromRow, partPatchToColumns } from '@/lib/trustStock/model';
import type { StockPart } from '@/components/platform/trust-stock/types';
import { logAudit } from '@/lib/audit/log';

/** A product under a stock line (or several, from an uploaded PF). */
export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireTrustStock('edit');
  if (deny) return deny;
  const body = await req.json().catch(() => ({})) as { itemId?: unknown; parts?: unknown };
  const itemId = typeof body.itemId === 'string' ? body.itemId : '';
  const list = (Array.isArray(body.parts) ? body.parts : []) as Partial<StockPart>[];
  if (!itemId || !list.length || list.length > 500) return NextResponse.json({ error: 'A stock line and its products are required' }, { status: 400 });
  const { data: line } = await admin.from('trust_stock_items').select('id').eq('id', itemId).is('deleted_at', null).maybeSingle();
  if (!line) return NextResponse.json({ error: 'Stock line not found' }, { status: 404 });
  const { count } = await admin.from('trust_stock_products').select('id', { count: 'exact', head: true }).eq('item_id', itemId);
  const rows = [];
  for (const [i, p] of list.entries()) {
    const cols = partPatchToColumns({ itemCode: p.itemCode, description: p.description, depth: p.depth, width: p.width, height: p.height, ordered: p.ordered, received: p.received ?? null, target: p.target, reorderAt: p.reorderAt ?? 25 });
    if ('error' in cols) return NextResponse.json({ error: cols.error }, { status: 400 });
    rows.push({ ...cols.update, item_id: itemId, sort_order: (count ?? 0) + i });
  }
  const { data, error } = await admin.from('trust_stock_products').insert(rows).select('*');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'trust_stock.products_added', resource: `${rows.length} product(s)` });
  return NextResponse.json({ parts: (data ?? []).map((r: unknown) => partFromRow(r, [])) });
}
