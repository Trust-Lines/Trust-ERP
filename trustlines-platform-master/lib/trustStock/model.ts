// Trust Stock rows (migration 195) ↔ the page's shapes (components/platform/trust-stock/types.ts).
// Shared by the API routes; pure, so it is tested without a database.

import type { StockPart, TrustStockItem } from '@/components/platform/trust-stock/types';

/* eslint-disable @typescript-eslint/no-explicit-any */

const n = (v: unknown) => (v == null || v === '' ? 0 : Number(v) || 0);
const label = (code: string | null | undefined) => (code ? String(code).replace(/_/g, ' ') : '');

/** A trust_stock_items row → the page's line. */
export function itemFromRow(r: any): TrustStockItem {
  const rule = r.payment_rule != null && r.payment_rule !== '' ? Number(String(r.payment_rule).replace('%', '')) : null;
  return {
    id: r.id, type: r.type ?? '', pfCode: r.pf_code ?? '', vendor: r.vendor_label ?? '', orderNo: r.order_no ?? '',
    pfSign: label(r.pf_sign_status) || 'NOT SIGNED', status: r.status ?? 'NOT_ORDERED',
    std: r.std ?? null, rtr: r.rtr ?? null, rto: r.rtd ?? null,
    pfUsd: n(r.pf_usd), pfTl: n(r.pf_tl), invUsd: n(r.invoice), invTl: n(r.invoice_tl),
    paymentRule: rule != null && Number.isFinite(rule) ? rule : null,
    paid1Usd: n(r.paid_usd1), paid1UsdDate: r.paid_usd1_date ?? null, paid2Usd: n(r.paid_usd2), paid2UsdDate: r.paid_usd2_date ?? null,
    paid1Tl: n(r.paid_tl1), paid1TlDate: r.paid_tl1_date ?? null, paid2Tl: n(r.paid_tl2), paid2TlDate: r.paid_tl2_date ?? null,
    notOrderedUsd: n(r.not_ordered_usd), notOrderedTl: n(r.not_ordered_tl),
  };
}

/** Page line field → column. vendor is resolved by the route (supplier code). */
export const ITEM_COLUMN: Record<string, string> = {
  type: 'type', pfCode: 'pf_code', orderNo: 'order_no', pfSign: 'pf_sign_status', status: 'status',
  std: 'std', rtr: 'rtr', rto: 'rtd',
  pfUsd: 'pf_usd', pfTl: 'pf_tl', invUsd: 'invoice', invTl: 'invoice_tl', paymentRule: 'payment_rule',
  paid1Usd: 'paid_usd1', paid1UsdDate: 'paid_usd1_date', paid2Usd: 'paid_usd2', paid2UsdDate: 'paid_usd2_date',
  paid1Tl: 'paid_tl1', paid1TlDate: 'paid_tl1_date', paid2Tl: 'paid_tl2', paid2TlDate: 'paid_tl2_date',
  notOrderedUsd: 'not_ordered_usd', notOrderedTl: 'not_ordered_tl',
};
const MONEY = new Set(['pf_usd', 'pf_tl', 'invoice', 'invoice_tl', 'paid_usd1', 'paid_usd2', 'paid_tl1', 'paid_tl2', 'not_ordered_usd', 'not_ordered_tl']);
const DATES = new Set(['std', 'rtr', 'rtd', 'paid_usd1_date', 'paid_usd2_date', 'paid_tl1_date', 'paid_tl2_date']);

/** A page patch → column values, or an error message. */
export function itemPatchToColumns(patch: Record<string, unknown>): { update: Record<string, unknown> } | { error: string } {
  const update: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    const col = ITEM_COLUMN[k];
    if (!col) continue;
    if (MONEY.has(col)) {
      const x = v === '' || v == null ? null : Number(v);
      if (x !== null && (!Number.isFinite(x) || Math.abs(x) > 1e11)) return { error: 'Amounts must be numbers' };
      update[col] = x === null ? null : Math.round(x * 100) / 100;
    } else if (DATES.has(col)) {
      if (v === '' || v == null) update[col] = null;
      else if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { error: 'Dates must be YYYY-MM-DD' };
      else update[col] = v;
    } else if (col === 'pf_sign_status') {
      update[col] = String(v ?? '').trim().toUpperCase().replace(/\s+/g, '_') || 'NOT_SIGNED';
    } else if (col === 'payment_rule') {
      update[col] = v === '' || v == null ? null : String(v).slice(0, 40);
    } else {
      const t = v == null ? '' : String(v).trim().slice(0, 200);
      update[col] = t || null;
    }
  }
  return { update };
}

/** "D=32.5\" W=40\" H=32.75\"" ↔ the three boxes on the page. */
export function splitDims(text: string | null | undefined): { depth: string; width: string; height: string } {
  const one = (k: string) => {
    const m = String(text ?? '').match(new RegExp(`(?:^|[^A-Za-z])${k}\\s*[=:]\\s*([\\d.,]+\\s*(?:"|''|”|in\\b|cm\\b|mm\\b)?)`, 'i'));
    return m ? m[1].replace(',', '.').replace(/''|”/, '"').trim() : '';
  };
  return { depth: one('D'), width: one('W'), height: one('H') };
}
export function joinDims(d: { depth?: string; width?: string; height?: string }): string | null {
  const parts = [['D', d.depth], ['W', d.width], ['H', d.height]].filter(([, v]) => v && String(v).trim()).map(([k, v]) => `${k}=${String(v).trim()}`);
  return parts.length ? parts.join(' ') : null;
}

/** Trust System default reorder point, percent. */
export const DEFAULT_REORDER_PCT = 25;

/** A trust_stock_products row and its live usages → the page's part. */
export function partFromRow(p: any, usages: any[]): StockPart {
  const sum = (kind: string) => usages.filter(u => u.kind === kind).reduce((s, u) => s + n(u.quantity), 0);
  const received = p.received_quantity == null ? null : n(p.received_quantity);
  const projects = [...new Set(usages.filter(u => u.kind !== 'RETURNED').map(u => [u.project_no, u.project_name].filter(Boolean).join(' ')).filter(Boolean))];
  return {
    id: p.id, itemCode: p.item_code ?? '', description: p.description ?? '', ...splitDims(p.dimensions),
    ordered: n(p.quantity), received,
    target: p.target_quantity == null ? (received ?? n(p.quantity)) : n(p.target_quantity),
    taken: sum('TAKEN'), returned: sum('RETURNED'), reserved: sum('RESERVED'),
    reorderAt: p.reorder_pct == null ? DEFAULT_REORDER_PCT : n(p.reorder_pct),
    usedIn: projects,
  };
}

/** A page part (edited fields only) → column values. Taken / returned / reserved come from the usages. */
export function partPatchToColumns(patch: Partial<StockPart>): { update: Record<string, unknown> } | { error: string } {
  const update: Record<string, unknown> = {};
  const qty = (v: unknown, nullable: boolean) => {
    if (v === '' || v == null) return nullable ? null : 0;
    const x = Number(v);
    return Number.isFinite(x) && x >= 0 && x < 1e9 ? Math.round(x * 100) / 100 : undefined;
  };
  if ('itemCode' in patch) {
    const t = String(patch.itemCode ?? '').trim().slice(0, 80);
    if (!t) return { error: 'Item code is required' };
    update.item_code = t;
  }
  if ('description' in patch) update.description = String(patch.description ?? '').trim().slice(0, 2000);
  if ('depth' in patch || 'width' in patch || 'height' in patch) update.dimensions = joinDims(patch);
  for (const [k, col, nullable] of [['ordered', 'quantity', false], ['received', 'received_quantity', true], ['target', 'target_quantity', true]] as const) {
    if (!(k in patch)) continue;
    const v = qty(patch[k], nullable);
    if (v === undefined) return { error: 'Quantities must be positive numbers' };
    update[col] = v;
  }
  if ('received' in patch) update.received_at = patch.received == null ? null : new Date().toISOString();
  if ('reorderAt' in patch) {
    const v = Number(patch.reorderAt);
    if (!Number.isFinite(v) || v < 0 || v > 100) return { error: 'Reorder % must be 0–100' };
    update.reorder_pct = v;
  }
  return { update };
}
