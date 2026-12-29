// Two-way link with the Trust System board (GM 2026-12-29): a change made on T-ERP's Production
// Board to a row, project or case that came from the Trust System is written to the Trust System
// too, through its own API (X-API-Key, acting as the integration user), so both systems show the
// same thing. Trust is written FIRST: if it refuses, T-ERP doesn't save either, and the user sees why.
// Rows, projects and cases made only in T-ERP (no trust id) are not sent.
//
// The other direction (Trust → T-ERP) is lib/trust/productionSync.ts, started the moment Trust
// broadcasts a change (components/platform/production/useTrustLive.ts).

/* eslint-disable @typescript-eslint/no-explicit-any */

import { trustConnection } from './board';

export type TrustSource = 'project' | 'missing_extra' | 'direct_order';
export type TrustResult = { ok: true; data: any } | { ok: false; error: string; status: number } | { skipped: true };

/** T-ERP production_items column → Trust System item field. */
export const TRUST_ITEM_FIELD: Record<string, string> = {
  order_type: 'orderType', po_sign_status: 'poSignStatus', pf_sign_status: 'pfSignStatus', status: 'status',
  std: 'std', etd: 'etd', rtr: 'rtr', rtd: 'rtd', ftd: 'ftd',
  po_usd: 'poUsd', pf_usd: 'pfUsd', pf_tl: 'pfTl', invoice: 'invoice', invoice_tl: 'invoiceTl',
  payment_rule: 'paymentRule', container_no: 'containerNo', container_date: 'containerDate',
  status_note: 'statusNote', price_notes: 'priceNotes', pf_code: 'pfCode',
  paid_usd1: 'paidUsd1', paid_usd2: 'paidUsd2', paid_tl1: 'paidTl1', paid_tl2: 'paidTl2',
  paid_usd1_date: 'paidUsd1Date', paid_usd2_date: 'paidUsd2Date', paid_tl1_date: 'paidTl1Date', paid_tl2_date: 'paidTl2Date',
  invoice_date: 'invoiceDate', invoice_number: 'invoiceNumber', invoice_transaction_no: 'invoiceTransactionNo', quick_book: 'quickBook',
  due_paid: 'duePaid',
};

const TRUST_TYPE: Record<string, string> = {
  Millwork: 'MILLWORK', Shelving: 'SHELVING', Ceiling: 'CEILING', Image: 'IMAGE', Furniture: 'FURNITURE', Decoration: 'DECORATION',
};

/**
 * The Trust System body for a T-ERP item update: only fields Trust has (vendor_id is mapped
 * separately), PO / USD not on Missing & Extra rows, a typed PF code only on Direct Order rows.
 * Text the user cleared goes as '' (Trust's DTO takes strings), dates and amounts as null.
 */
export function toTrustItemPatch(update: Record<string, unknown>, source: TrustSource): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(update)) {
    const f = TRUST_ITEM_FIELD[k];
    if (!f) continue;
    if (k === 'po_usd' && source === 'missing_extra') continue;
    if (k === 'pf_code' && source !== 'direct_order') continue;
    if (k === 'price_notes') { out[f] = v ?? {}; continue; }
    const text = ['order_type', 'payment_rule', 'container_no', 'status_note', 'invoice_number', 'invoice_transaction_no', 'quick_book', 'pf_code'].includes(k);
    out[f] = v == null && text ? '' : v;
  }
  return out;
}

async function call(method: string, path: string, body?: unknown): Promise<TrustResult> {
  const conn = trustConnection();
  if ('error' in conn) return { ok: false, status: 503, error: `Trust System ${conn.error}` };
  let res: Response;
  try {
    res = await fetch(`${conn.base}/${path}`, {
      method,
      headers: { 'X-API-Key': conn.key, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store', signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    console.error('[trust write]', method, path, e instanceof Error ? e.message : e);
    return { ok: false, status: 502, error: 'Could not reach the Trust System — nothing was saved' };
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join(', ') : (data?.message ?? data?.error ?? `HTTP ${res.status}`);
    console.error('[trust write]', method, path, res.status, msg);
    return { ok: false, status: res.status >= 500 ? 502 : res.status, error: `Trust System: ${msg}` };
  }
  return { ok: true, data: data?.data ?? data };
}

// Trust vendor ids by code, and custom type ids by code (5 minutes per server instance).
let vendorCache: { at: number; byCode: Map<string, string> } | null = null;
async function trustVendorId(admin: any, supplierId: string | null): Promise<string | null | undefined> {
  if (!supplierId) return null;
  const { data: s } = await admin.from('suppliers').select('code').eq('id', supplierId).maybeSingle();
  const code = String(s?.code ?? '').toUpperCase();
  if (!code) return undefined;
  if (!vendorCache || Date.now() - vendorCache.at > 300_000) {
    const r = await call('GET', 'vendors');
    if (!('ok' in r) || !r.ok) return undefined;
    const list = (Array.isArray(r.data) ? r.data : []) as { id: string; code?: string }[];
    vendorCache = { at: Date.now(), byCode: new Map(list.filter(v => v.code).map(v => [String(v.code).toUpperCase(), v.id])) };
  }
  return vendorCache.byCode.get(code);
}

let typeCache: { at: number; byCode: Map<string, string> } | null = null;
async function trustCustomTypeId(name: string, code: string): Promise<string | null> {
  const key = code.toUpperCase();
  if (!typeCache || Date.now() - typeCache.at > 300_000) {
    const r = await call('GET', 'custom-types');
    const list = ('ok' in r && r.ok && Array.isArray(r.data) ? r.data : []) as { id: string; code?: string }[];
    typeCache = { at: Date.now(), byCode: new Map(list.filter(t => t.code).map(t => [String(t.code).toUpperCase(), t.id])) };
  }
  const hit = typeCache.byCode.get(key);
  if (hit) return hit;
  const made = await call('POST', 'custom-types', { name: name.slice(0, 50), code: key, isGlobal: true });
  if ('ok' in made && made.ok && made.data?.id) { typeCache.byCode.set(key, made.data.id); return made.data.id; }
  return null;
}

interface ItemRef { trust_id: string | null; source: string; case_id: string | null }

/** The Trust id of a row's case (Direct Order item paths need it). */
async function caseTrustId(admin: any, caseId: string | null): Promise<string | null> {
  if (!caseId) return null;
  const { data } = await admin.from('production_cases').select('trust_id').eq('id', caseId).maybeSingle();
  return data?.trust_id ?? null;
}

/** Write a T-ERP item update to the Trust System row it came from. */
export async function pushItemUpdate(admin: any, item: ItemRef, update: Record<string, unknown>): Promise<TrustResult> {
  if (!item.trust_id) return { skipped: true };
  const source = item.source as TrustSource;
  const body = toTrustItemPatch(update, source);
  if ('vendor_id' in update) {
    const v = await trustVendorId(admin, (update.vendor_id as string | null) ?? null);
    if (v === undefined) return { ok: false, status: 400, error: 'This vendor is not in the Trust System (same code) — add it there first' };
    body.vendorId = v;
  }
  if (!Object.keys(body).length) return { skipped: true };
  const id = encodeURIComponent(item.trust_id);
  if (source === 'project') return call('PATCH', `projects/items/${id}`, body);
  if (source === 'missing_extra') return call('PATCH', `missing-extra/items/${id}`, body);
  const parent = await caseTrustId(admin, item.case_id);
  if (!parent) return { skipped: true };
  return call('PATCH', `direct-orders/${encodeURIComponent(parent)}/items/${id}`, body);
}

/** Delete (Trust: to its trash) the Trust System row a T-ERP row came from. */
export async function pushItemDelete(admin: any, item: ItemRef & { project_id: string | null }): Promise<TrustResult> {
  if (!item.trust_id) return { skipped: true };
  const id = encodeURIComponent(item.trust_id);
  if (item.source === 'missing_extra') return call('DELETE', `missing-extra/items/${id}`);
  if (item.source === 'direct_order') {
    const parent = await caseTrustId(admin, item.case_id);
    return parent ? call('DELETE', `direct-orders/${encodeURIComponent(parent)}/items/${id}`) : { skipped: true };
  }
  const { data: p } = await admin.from('projects').select('trust_project_id').eq('id', item.project_id).maybeSingle();
  if (!p?.trust_project_id) return { skipped: true };
  return call('DELETE', `projects/${encodeURIComponent(p.trust_project_id)}/items/${id}`);
}

/** Add a row to the Trust System project / case a T-ERP project / case came from. Its Trust id, or skipped. */
export async function pushItemCreate(admin: any, at: { project_id: string | null; case_id: string | null; source: string },
  type: string, customTypeCode: string | null): Promise<TrustResult> {
  let path: string | null = null;
  if (at.case_id) {
    const parent = await caseTrustId(admin, at.case_id);
    if (parent) path = at.source === 'missing_extra' ? `missing-extra/cases/${encodeURIComponent(parent)}/items` : `direct-orders/${encodeURIComponent(parent)}/items`;
  } else if (at.project_id && at.source === 'project') {
    const { data: p } = await admin.from('projects').select('trust_project_id').eq('id', at.project_id).maybeSingle();
    if (p?.trust_project_id) path = `projects/${encodeURIComponent(p.trust_project_id)}/items`;
  }
  if (!path) return { skipped: true };
  const std = TRUST_TYPE[type];
  let body: Record<string, unknown>;
  if (std && !customTypeCode) body = { type: std };
  else {
    const ct = await trustCustomTypeId(type, customTypeCode ?? type.slice(0, 3));
    if (!ct) return { ok: false, status: 502, error: 'Trust System: could not add this custom type' };
    body = { customTypeId: ct };
  }
  return call('POST', path, body);
}

/** Half toolbar → the Trust System's own bulk half endpoints. */
export async function pushHalf(admin: any, kind: TrustSource, ids: string[], halfOfYear: string | null, halfYear: number | null): Promise<TrustResult> {
  const table = kind === 'project' ? 'projects' : 'production_cases';
  const col = kind === 'project' ? 'trust_project_id' : 'trust_id';
  const { data } = await admin.from(table).select(col).in('id', ids);
  const trustIds = (data ?? []).map((r: any) => r[col]).filter(Boolean);
  if (!trustIds.length) return { skipped: true };
  const body = { halfOfYear, halfYear };
  if (kind === 'project') return call('PATCH', 'projects/bulk/half', { projectIds: trustIds, ...body });
  if (kind === 'missing_extra') return call('PATCH', 'missing-extra/cases/bulk/half', { caseIds: trustIds, ...body });
  return call('PATCH', 'direct-orders/bulk/half', { projectIds: trustIds, ...body });
}

/** Rename / address / delete of a project or case the Trust System also has. */
export async function pushBlock(admin: any, kind: 'project' | 'missing_extra' | 'direct_order', id: string,
  op: { delete: true } | { patch: Record<string, unknown>; path?: 'move-region' }): Promise<TrustResult> {
  const table = kind === 'project' ? 'projects' : 'production_cases';
  const col = kind === 'project' ? 'trust_project_id' : 'trust_id';
  const { data } = await admin.from(table).select(col).eq('id', id).maybeSingle();
  const tid = data?.[col];
  if (!tid) return { skipped: true };
  const base = kind === 'project' ? `projects/${encodeURIComponent(tid)}`
    : kind === 'missing_extra' ? `missing-extra/cases/${encodeURIComponent(tid)}` : `direct-orders/${encodeURIComponent(tid)}`;
  if ('delete' in op) return call('DELETE', base);
  if (!Object.keys(op.patch).length) return { skipped: true };
  return call('PATCH', op.path ? `${base}/${op.path}` : base, op.patch);
}

/** A Trust failure as the route's answer, or null when Trust took it (or wasn't involved). */
export function trustFailure(r: TrustResult): { error: string; status: number } | null {
  return 'ok' in r && !r.ok ? { error: r.error, status: r.status } : null;
}

/** Fields of a Trust item answer to store on the T-ERP copy, so the next sync has nothing to redo. */
export function syncedFields(r: TrustResult): Record<string, unknown> {
  if (!('ok' in r) || !r.ok || !r.data?.id) return {};
  const it = r.data;
  const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);
  return {
    pf_code: it.pfCode || null,
    status: it.status ?? undefined,
    std: day(it.std), etd: day(it.etd), rtr: day(it.rtr), rtd: day(it.rtd), rdy: day(it.rdy), ftd: day(it.ftd), snd: day(it.snd),
    trust_raw: it, trust_synced_at: new Date().toISOString(),
  };
}

/**
 * Create Missing & Extra / Direct Order in the Trust System (its own numbering rules), custom types
 * as extra rows. T-ERP then takes the case and its rows from Trust by the sync, so both share ids.
 */
export async function pushCaseCreate(admin: any, kind: 'missing_extra' | 'direct_order', c: {
  caseType?: string; caseIndex?: number; baseProjectId?: string | null; baseProjectNo?: string; baseProjectName?: string;
  code?: string; name?: string; address?: string | null; bucket: string;
}, types: { type: string; code: string | null }[]): Promise<TrustResult> {
  const std = types.filter(t => !t.code && TRUST_TYPE[t.type]).map(t => TRUST_TYPE[t.type]);
  const custom = types.filter(t => t.code || !TRUST_TYPE[t.type]);
  let made: TrustResult;
  if (kind === 'missing_extra') {
    let baseTrust: string | null = null;
    if (c.baseProjectId) {
      const { data } = await admin.from('projects').select('trust_project_id').eq('id', c.baseProjectId).maybeSingle();
      baseTrust = data?.trust_project_id ?? null;
    }
    made = await call('POST', 'missing-extra/cases', {
      ...(baseTrust ? { baseProjectId: baseTrust } : { legacyProjectNo: c.baseProjectNo, legacyProjectName: c.baseProjectName }),
      caseIndex: c.caseIndex, section: c.bucket, caseType: c.caseType, types: std,
    });
  } else {
    made = await call('POST', 'direct-orders', { projectNo: c.code, name: c.name, address: c.address ?? '', bucket: c.bucket, types: std });
  }
  if (!('ok' in made) || !made.ok || !made.data?.id) return made;
  const tid = encodeURIComponent(made.data.id);
  for (const t of custom) {
    const ct = await trustCustomTypeId(t.type, t.code ?? t.type.slice(0, 3));
    if (!ct) return { ok: false, status: 502, error: `Trust System: could not add the type ${t.type}` };
    const r = await call('POST', kind === 'missing_extra' ? `missing-extra/cases/${tid}/items` : `direct-orders/${tid}/items`, { customTypeId: ct });
    if ('ok' in r && !r.ok) return r;
  }
  return made;
}
