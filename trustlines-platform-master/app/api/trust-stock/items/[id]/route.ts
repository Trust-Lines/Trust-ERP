import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { PRICE_FIELDS, boardPatchToColumns } from '@/lib/trustStock/model';
import { datesForStatusChange, type DateField } from '@/lib/production/board';
import { logAudit } from '@/lib/audit/log';

type Params = { params: Promise<{ id: string }> };

/**
 * A Trust Stock line changed on the page's board (the Production Board's table, same field names).
 * STATUS fills / clears its dates like the Production Board (the Trust System uses the same engine);
 * the PF code is typed by hand here, never worked out.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { user, admin, can, deny } = await requireTrustStock('edit');
  if (deny) return deny;
  const { id } = await params;
  const cols = boardPatchToColumns(await req.json().catch(() => ({})) as Record<string, unknown>);
  if ('error' in cols) return NextResponse.json({ error: cols.error }, { status: 400 });
  const update: Record<string, unknown> = { ...cols.update };
  if (!Object.keys(update).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
  if (!can.prices && Object.keys(update).some(k => PRICE_FIELDS.has(k))) {
    return NextResponse.json({ error: 'Your role can\u2019t change stock prices (Roles page → Trust Stock)' }, { status: 403 });
  }

  const { data: cur } = await admin.from('trust_stock_items').select('id, status, std, etd, rtr, rtd, rdy, ftd, snd, pf_code')
    .eq('id', id).is('deleted_at', null).maybeSingle();
  if (!cur) return NextResponse.json({ error: 'Stock line not found' }, { status: 404 });

  // A PF code is used once (GM 2026-12-30): not on another stock line, not on a Production Board row.
  if (update.pf_code && update.pf_code !== cur.pf_code) {
    const code = String(update.pf_code).replace(/[%_\\]/g, m => `\\${m}`);
    const [s, pr] = await Promise.all([
      admin.from('trust_stock_items').select('id').ilike('pf_code', code).is('deleted_at', null).neq('id', id).limit(1),
      admin.from('production_items').select('id').ilike('pf_code', code).is('deleted_at', null).limit(1),
    ]);
    if (s.data?.length || pr.data?.length) return NextResponse.json({ error: `${String(update.pf_code)} is already used${s.data?.length ? ' on another stock line' : ' on the Production Board'}` }, { status: 409 });
  }
  if ('status' in update && update.status !== cur.status) {
    const patch = datesForStatusChange(String(update.status), cur as Partial<Record<DateField, string | null>>);
    for (const [k, v] of Object.entries(patch)) if (!(k in update)) update[k] = v;
  }
  if ('vendor_id' in update) {
    const { data: s } = update.vendor_id
      ? await admin.from('suppliers').select('code, name').eq('id', update.vendor_id).maybeSingle()
      : { data: null };
    if (update.vendor_id && !s) return NextResponse.json({ error: 'Vendor not found' }, { status: 400 });
    update.vendor_label = s ? [s.code, s.name].filter(Boolean).join(' - ') : null;
  }
  update.updated_at = new Date().toISOString();

  const { error } = await admin.from('trust_stock_items').update(update).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'trust_stock.item_updated', resource: (update.pf_code as string) ?? cur.pf_code ?? id, newValue: { fields: Object.keys(update) } });
  return NextResponse.json({ item: { id } });
}

/** Archive (deleted_at) — kept in the database. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireTrustStock('delete');
  if (deny) return deny;
  const { id } = await params;
  // A line with products already taken / reserved for a project stays (GM 2026-12-30).
  const { data: prods } = await admin.from('trust_stock_products').select('id').eq('item_id', id).is('deleted_at', null).limit(1000);
  const ids = ((prods ?? []) as { id: string }[]).map(p => p.id);
  if (ids.length) {
    const { count: used } = await admin.from('trust_stock_usages').select('id', { count: 'exact', head: true }).in('product_id', ids).is('deleted_at', null);
    if (used) return NextResponse.json({ error: 'Products of this line are already used in projects; it can\u2019t be deleted' }, { status: 409 });
  }
  const now = new Date().toISOString();
  const { data, error } = await admin.from('trust_stock_items').update({ deleted_at: now, updated_at: now }).eq('id', id).is('deleted_at', null).select('pf_code').maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Stock line not found' }, { status: 404 });
  await logAudit({ actorId: user.id, action: 'trust_stock.item_deleted', resource: (data.pf_code as string) ?? id });
  return NextResponse.json({ ok: true });
}
