import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { boardPatchToColumns } from '@/lib/trustStock/model';
import { datesForStatusChange, type DateField } from '@/lib/production/board';
import { logAudit } from '@/lib/audit/log';

type Params = { params: Promise<{ id: string }> };

/**
 * A Trust Stock line changed on the page's board (the Production Board's table, same field names).
 * STATUS fills / clears its dates like the Production Board (the Trust System uses the same engine);
 * the PF code is typed by hand here, never worked out.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireTrustStock();
  if (deny) return deny;
  const { id } = await params;
  const cols = boardPatchToColumns(await req.json().catch(() => ({})) as Record<string, unknown>);
  if ('error' in cols) return NextResponse.json({ error: cols.error }, { status: 400 });
  const update: Record<string, unknown> = { ...cols.update };
  if (!Object.keys(update).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });

  const { data: cur } = await admin.from('trust_stock_items').select('id, status, std, etd, rtr, rtd, rdy, ftd, snd, pf_code')
    .eq('id', id).is('deleted_at', null).maybeSingle();
  if (!cur) return NextResponse.json({ error: 'Stock line not found' }, { status: 404 });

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
