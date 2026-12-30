// Trust Stock: the Trust System's stock module copied into T-ERP (GM 2026-12-30 — the Trust System
// closes at new year 2027). Read only on the Trust side (GET trust-stock/groups, trust-stock/products).
//
// Repeatable: every copied row keeps the Trust record it was made from (trust_raw). A row is
// rewritten only when the Trust System's record differs from that one — i.e. it changed THERE
// since the last import — so changes made in T-ERP are not overwritten by an unchanged Trust row.
// A copied row whose Trust record is gone is archived (deleted_at), never removed.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { trustConnection } from './board';

const TYPE_NAME: Record<string, string> = {
  MILLWORK: 'Millwork', SHELVING: 'Shelving', CEILING: 'Ceiling', IMAGE: 'Image', FURNITURE: 'Furniture', DECORATION: 'Decoration',
};
const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);
const num = (v: unknown) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** Stable JSON (sorted keys) — "did the Trust record change since the last import?" */
export function stableJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  return `{${Object.keys(v as object).sort().map(k => `${JSON.stringify(k)}:${stableJson((v as any)[k])}`).join(',')}}`;
}
export const sameRecord = (a: unknown, b: unknown) => stableJson(a) === stableJson(b);

/** A Trust stock line → T-ERP columns (vendor resolved by code). */
export function stockItemRow(it: any, groupId: string, vendorId: string | null) {
  const custom = it.customType ?? null;
  return {
    group_id: groupId,
    type: custom?.name ?? TYPE_NAME[String(it.type ?? '')] ?? (it.type ? String(it.type) : null),
    custom_type_code: custom?.code ?? null,
    vendor_id: vendorId,
    vendor_label: it.vendor ? [it.vendor.code, it.vendor.name].filter(Boolean).join(' - ') : null,
    pf_code: it.pfCode || null, order_no: it.orderNo || null, order_type: it.orderType || null,
    pf_sign_status: it.pfSignStatus || 'NOT_SIGNED', po_sign_status: it.poSignStatus || 'NOT_SIGNED', status: it.status || null,
    std: day(it.std), etd: day(it.etd), rtr: day(it.rtr), rtd: day(it.rtd), rdy: day(it.rdy), ftd: day(it.ftd), snd: day(it.snd),
    pf_usd: num(it.pfUsd), pf_tl: num(it.pfTl), invoice: num(it.invoice), invoice_tl: num(it.invoiceTl),
    paid_usd1: num(it.paidUsd1), paid_usd2: num(it.paidUsd2), paid_tl1: num(it.paidTl1), paid_tl2: num(it.paidTl2),
    paid_usd1_date: day(it.paidUsd1Date), paid_usd2_date: day(it.paidUsd2Date), paid_tl1_date: day(it.paidTl1Date), paid_tl2_date: day(it.paidTl2Date),
    payment_rule: it.paymentRule ?? null, status_note: it.statusNote ?? null, price_notes: it.priceNotes ?? null,
    description: it.description ?? null, pf_date: day(it.pfDate), pdf_file_name: it.pdfFileName ?? null,
  };
}

/** A Trust stock product (its list form) → T-ERP columns. */
export function stockProductRow(p: any, itemId: string, sortOrder: number) {
  return {
    item_id: itemId, item_code: String(p.itemCode ?? ''), description: String(p.description ?? ''),
    category: p.category ?? null, dimensions: p.dimensions ?? null,
    quantity: num(p.quantity ?? p.ordered) ?? 0, received_quantity: num(p.received), received_at: p.receivedAt ?? null,
    target_quantity: num(p.target), reorder_pct: num(p.reorderPct),
    unit_price: num(p.unitPrice), total_price: num(p.totalPrice), currency: p.currency || 'USD', sort_order: sortOrder,
  };
}

/** The product fields T-ERP keeps (the computed stock figures are left out: they follow the usages). */
const productRaw = (p: any) => ({
  itemCode: p.itemCode, description: p.description, category: p.category, dimensions: p.dimensions, quantity: p.quantity,
  received: p.received, receivedAt: p.receivedAt, target: p.target, reorderPct: p.reorderPct,
  unitPrice: p.unitPrice, totalPrice: p.totalPrice, currency: p.currency,
});

export interface StockSyncReport {
  ok: boolean; error?: string; ms: number;
  groups: { read: number; written: number; archived: number };
  items: { read: number; written: number; archived: number };
  products: { read: number; written: number; archived: number };
  usages: { read: number; written: number; archived: number };
  vendorsMissing: string[];
}

export async function syncTrustStock(db: any): Promise<StockSyncReport> {
  const t0 = Date.now();
  const now = new Date().toISOString();
  const z = () => ({ read: 0, written: 0, archived: 0 });
  const report: StockSyncReport = { ok: false, ms: 0, groups: z(), items: z(), products: z(), usages: z(), vendorsMissing: [] };
  const conn = trustConnection();
  if ('error' in conn) return { ...report, error: `Trust System ${conn.error}`, ms: Date.now() - t0 };
  const get = async (path: string) => {
    const res = await fetch(`${conn.base}/${path}`, { headers: { 'X-API-Key': conn.key, Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`Trust GET ${path} → ${res.status}`);
    const d = await res.json();
    return Array.isArray(d) ? d : (d?.data ?? []);
  };

  try {
    const groups: any[] = await get('trust-stock/groups');
    const products: any[] = await get('trust-stock/products');
    report.groups.read = groups.length;

    const { data: suppliers } = await db.from('suppliers').select('id, code').limit(5000);
    const supplierByCode = new Map<string, string>((suppliers ?? []).filter((s: any) => s.code).map((s: any) => [String(s.code).toUpperCase(), s.id]));
    const missing = new Set<string>();

    // T-ERP rows already copied, by Trust id.
    async function have(table: string, ids: string[], cols = 'id, trust_id, trust_raw, deleted_at') {
      const out = new Map<string, any>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await db.from(table).select(cols).in('trust_id', ids.slice(i, i + 200));
        if (error) throw new Error(`${table}: ${error.message}`);
        for (const r of data ?? []) out.set(r.trust_id, r);
      }
      return out;
    }
    /** Insert, or update when the Trust record changed since the last import (or the row was archived). */
    async function put(table: string, existing: any, row: Record<string, unknown>, raw: unknown, tally: { written: number }): Promise<string> {
      if (existing && !existing.deleted_at && sameRecord(existing.trust_raw, raw)) return existing.id;
      const body = { ...row, trust_raw: raw, updated_at: now, deleted_at: null };
      const q = existing
        ? db.from(table).update(body).eq('id', existing.id).select('id').single()
        : db.from(table).insert(body).select('id').single();
      const { data, error } = await q;
      if (error) throw new Error(`${table}: ${error.message}`);
      tally.written++;
      return data.id;
    }

    // ── Groups and their PF lines ──
    const groupHave = await have('trust_stock_groups', groups.map(g => g.id));
    const allItems = groups.flatMap(g => (g.items ?? []).filter((i: any) => !i.deletedAt).map((i: any) => ({ ...i, _group: g.id })));
    report.items.read = allItems.length;
    const itemHave = await have('trust_stock_items', allItems.map(i => i.id));
    const groupIdOf = new Map<string, string>();
    for (const g of groups) {
      const { items: _items, ...raw } = g;
      groupIdOf.set(g.id, await put('trust_stock_groups', groupHave.get(g.id),
        { code: String(g.code ?? '').trim(), name: g.name ?? '', notes: g.notes ?? null, trust_id: g.id }, raw, report.groups));
    }
    const itemIdOf = new Map<string, string>();
    for (const it of allItems) {
      const code = String(it.vendor?.code ?? '').toUpperCase();
      const vendorId = code ? supplierByCode.get(code) ?? null : null;
      if (code && !vendorId) missing.add(code);
      const { _group, ...raw } = it;
      itemIdOf.set(it.id, await put('trust_stock_items', itemHave.get(it.id),
        { ...stockItemRow(it, groupIdOf.get(_group)!, vendorId), trust_id: it.id }, raw, report.items));
    }

    // ── Products ──
    const liveProducts = products.filter(p => itemIdOf.has(p.stockItem?.id));
    report.products.read = liveProducts.length;
    const productHave = await have('trust_stock_products', liveProducts.map(p => p.id));
    const productIdOf = new Map<string, string>();
    const order = new Map<string, number>();
    for (const p of liveProducts) {
      const n = order.get(p.stockItem.id) ?? 0; order.set(p.stockItem.id, n + 1);
      productIdOf.set(p.id, await put('trust_stock_products', productHave.get(p.id),
        { ...stockProductRow(p, itemIdOf.get(p.stockItem.id)!, n), trust_id: p.id }, productRaw(p), report.products));
    }

    // ── Usages (taken / returned / reserved for a Production Board row) ──
    const usages = liveProducts.flatMap(p => (p.usages ?? []).map((u: any) => ({ ...u, _product: p.id })));
    report.usages.read = usages.length;
    const usageHave = await have('trust_stock_usages', usages.map(u => u.id), 'id, trust_id, deleted_at');
    const rowIds = [...new Set(usages.map(u => u.projectItemId).filter(Boolean))] as string[];
    const rowOf = new Map<string, string>();
    for (let i = 0; i < rowIds.length; i += 200) {
      const { data } = await db.from('production_items').select('id, trust_id').in('trust_id', rowIds.slice(i, i + 200));
      for (const r of data ?? []) rowOf.set(r.trust_id, r.id);
    }
    const newUsages = usages.filter(u => { const e = usageHave.get(u.id); return !e || e.deleted_at; });
    for (const u of newUsages) {
      const row = {
        product_id: productIdOf.get(u._product)!, production_item_id: rowOf.get(u.projectItemId) ?? null,
        kind: ['TAKEN', 'RETURNED', 'RESERVED'].includes(u.kind) ? u.kind : 'TAKEN', quantity: num(u.quantity) ?? 0,
        note: u.note ?? null, taken_by: u.takenBy ?? null, project_no: u.projectNo ?? null, project_name: u.projectName ?? null,
        project_pf_code: u.projectPfCode ?? null, trust_project_item_id: u.projectItemId ?? null, trust_id: u.id,
        created_at: u.createdAt ?? now, deleted_at: null,
      };
      const e = usageHave.get(u.id);
      const { error } = e
        ? await db.from('trust_stock_usages').update(row).eq('id', e.id)
        : await db.from('trust_stock_usages').insert(row);
      if (error) throw new Error(`trust_stock_usages: ${error.message}`);
      report.usages.written++;
    }

    // ── Archive copied rows whose Trust record is gone (rows saved after this import began are kept) ──
    async function archiveGone(table: string, seen: Set<string>, tally: { archived: number }, stamp = 'updated_at') {
      const { data, error } = await db.from(table).select('id, trust_id').not('trust_id', 'is', null).is('deleted_at', null).lt(stamp, now).limit(10000);
      if (error) throw new Error(`${table}: ${error.message}`);
      const gone = (data ?? []).filter((r: any) => !seen.has(r.trust_id)).map((r: any) => r.id);
      if (!gone.length) return;
      const { error: e } = await db.from(table).update({ deleted_at: now }).in('id', gone);
      if (e) throw new Error(`${table}: ${e.message}`);
      tally.archived += gone.length;
    }
    // Only when Trust answered with something: an empty answer must not archive everything.
    if (groups.length) {
      await archiveGone('trust_stock_groups', new Set(groups.map(g => g.id)), report.groups);
      await archiveGone('trust_stock_items', new Set(allItems.map(i => i.id)), report.items);
      await archiveGone('trust_stock_products', new Set(liveProducts.map(p => p.id)), report.products);
      await archiveGone('trust_stock_usages', new Set(usages.map(u => u.id)), report.usages, 'created_at');
    }

    report.vendorsMissing = [...missing];
    return { ...report, ok: true, ms: Date.now() - t0 };
  } catch (e) {
    return { ...report, error: e instanceof Error ? e.message : String(e), ms: Date.now() - t0 };
  }
}
