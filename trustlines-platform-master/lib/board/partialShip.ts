// Partial Shipped (board_partial_shipments, migration 181): part of a project's Trust rows left
// before the rest. Those rows get a card of their own — "Partial Shipped", then Ready For
// Installation when they arrive — and the rest stay on the project's card where they are. The two
// cards point at each other until the rest arrives and they are joined again.

/* eslint-disable @typescript-eslint/no-explicit-any */

import type { TrustItem } from '@/lib/trust/board';

/** Roles-page switch: mark part of a project shipped / arrived / join it again. */
export const PARTIAL_SHIP_KEY = 'edit.board_partial_ship';
/** Roles page: the same, only on projects where the person is the T-Lines PM. */
export const PARTIAL_SHIP_OWN_KEY = 'edit.board_partial_ship_own';

export interface PartialShipment {
  id: string;
  projectNo: string;
  items: string[];
  shippedOn: string;
  arrivedOn: string | null;
}

/** What a card says about its twin (the other part of the same project). */
export interface PartialInfo {
  /** part = the shipped rows' card; rest = the project's own card with what is left. */
  role: 'part' | 'rest';
  shipmentId: string;
  shippedOn: string;
  arrivedOn: string | null;
  twinId: string;
  /** Filled in once the board knows where the twin is. */
  twinStage?: string;
  twinStageLabel?: string;
}

/**
 * A stable key per Trust row: its PF code, else its type and its place among that type's rows
 * with no PF code ("CURTAINS#1"). Worked out on the project's full list, before any split.
 */
export function withItemKeys<T extends TrustItem>(items: readonly T[] | null | undefined): (T & { key: string })[] {
  const seen = new Map<string, number>();
  return (items ?? []).map(i => {
    const pf = i.pfCode?.trim();
    if (pf) return { ...i, key: `pf:${pf.toUpperCase()}` };
    const t = (i.type ?? '').trim().toUpperCase() || 'ROW';
    const n = (seen.get(t) ?? 0) + 1;
    seen.set(t, n);
    return { ...i, key: `${t}#${n}` };
  });
}

/** The shipped rows and the ones left behind. */
export function splitShipped<T extends { key?: string }>(items: readonly T[], shipped: readonly string[]): { part: T[]; rest: T[] } {
  const keys = new Set(shipped);
  return { part: items.filter(i => !!i.key && keys.has(i.key)), rest: items.filter(i => !i.key || !keys.has(i.key)) };
}

export const partialNotReady = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /board_partial_shipments/.test(e.message ?? ''));

/** The open shipments by project number. Empty before migration 181. */
export async function loadPartialShipments(admin: any): Promise<Map<string, PartialShipment>> {
  const out = new Map<string, PartialShipment>();
  try {
    const { data, error } = await admin.from('board_partial_shipments')
      .select('id, project_no, items, shipped_on, arrived_on').is('closed_at', null).limit(2000);
    if (error) return out;
    for (const r of (data ?? []) as { id: string; project_no: string; items: string[] | null; shipped_on: string; arrived_on: string | null }[]) {
      out.set(r.project_no, { id: r.id, projectNo: r.project_no, items: r.items ?? [], shippedOn: r.shipped_on, arrivedOn: r.arrived_on });
    }
  } catch { /* none */ }
  return out;
}

const norm = (v: string | null | undefined) => (v ?? '').trim().toUpperCase();

/**
 * A partly shipped project's card shows only its own rows in the pop-up tables (PO + PF,
 * Production, Shipping): the rows with one of its PF codes, and rows with no PF code of a type it
 * has. Any other card: every row.
 */
export function rowsForCard<R extends { type: string | null; pfCode?: string | null; rowKey?: string }>(
  rows: R[], partial: PartialInfo | null | undefined, cardItems: readonly TrustItem[] | null | undefined,
): R[] {
  if (!partial) return rows;
  const items = cardItems ?? [];
  // Rows keyed like the card's types (also for PF-blind people): by key.
  const keys = new Set(items.map(i => i.key).filter(Boolean));
  if (rows.some(r => r.rowKey && keys.has(r.rowKey))) return rows.filter(r => !!r.rowKey && keys.has(r.rowKey));
  const pfs = new Set(items.map(i => norm(i.pfCode)).filter(Boolean));
  const types = new Set(items.map(i => norm(i.type)).filter(Boolean));
  return rows.filter(r => (norm(r.pfCode) ? pfs.has(norm(r.pfCode)) : types.has(norm(r.type))));
}

/**
 * On the rest's card, the rows that already left with the partial shipment (TrustItem.sentEarly):
 * they stay on the card, in another colour, and count for nothing late — they are done. Matched by
 * PF code; a row with no PF code (the T-Lines side never gets them) by a type whose rows all left. Pure.
 */
export function sentEarlyIds<R extends { id: string; type: string | null; pfCode?: string | null; rowKey?: string }>(
  rows: R[], cardItems: readonly TrustItem[] | null | undefined,
): Set<string> {
  const items = cardItems ?? [];
  const sent = items.filter(i => i.sentEarly);
  if (!sent.length) return new Set();
  // By the row key when the rows carry the card's keys (PF-blind people get tokens, no PF codes).
  const allKeys = new Set(items.map(i => i.key).filter(Boolean));
  if (rows.some(r => r.rowKey && allKeys.has(r.rowKey))) {
    const sentKeys = new Set(sent.map(i => i.key).filter(Boolean));
    return new Set(rows.filter(r => !!r.rowKey && sentKeys.has(r.rowKey)).map(r => r.id));
  }
  const pfs = new Set(sent.map(i => norm(i.pfCode)).filter(Boolean));
  const stayingTypes = new Set(items.filter(i => !i.sentEarly).map(i => norm(i.type)));
  const sentTypes = new Set(sent.map(i => norm(i.type)).filter(t => t && !stayingTypes.has(t)));
  return new Set(rows.filter(r => (norm(r.pfCode) ? pfs.has(norm(r.pfCode)) : sentTypes.has(norm(r.type)))).map(r => r.id));
}

/**
 * A shipped row's key after its project number changed in the Trust System: the number inside a PF
 * code ("pf:BTM-P12P-R-C01" → "pf:BTM-12P-R-C01", as a whole "-" part only). Type keys
 * ("CEILING#1") have no number and stay. Pure.
 */
export function remapItemKeys(items: readonly string[], oldNo: string, newNo: string): string[] {
  const from = norm(oldNo), to = norm(newNo);
  if (!from || !to || from === to) return [...items];
  return items.map(k => {
    if (!k.startsWith('pf:')) return k;
    const parts = k.slice(3).split('-');
    const out: string[] = [];
    const want = from.split('-');
    for (let i = 0; i < parts.length;) {
      if (want.every((w, j) => norm(parts[i + j]) === w)) { out.push(to); i += want.length; }
      else { out.push(parts[i]); i++; }
    }
    return `pf:${out.join('-')}`;
  });
}

/**
 * trust-sync cron: open shipments follow their Trust project. A shipment with no Trust id yet takes
 * it from the project with its number; one whose project now has another number moves to it (PF
 * keys too), with an audit entry. Bounded (open shipments only), idempotent. Before migration 199:
 * does nothing.
 */
export async function followTrustRenames(admin: any, projects: readonly { id: string; projectNo: string }[], audit: (p: { action: string; resource: string; oldValue: unknown; newValue: unknown }) => Promise<void>): Promise<{ linked: number; moved: number }> {
  const res = { linked: 0, moved: 0 };
  const { data, error } = await admin.from('board_partial_shipments')
    .select('id, project_no, items, trust_project_id').is('closed_at', null).limit(2000);
  if (error || !projects.length) return res;
  const byId = new Map(projects.map(p => [p.id, p]));
  const byNo = new Map(projects.map(p => [norm(p.projectNo), p]));
  const openNos = new Set((data ?? []).map((r: any) => norm(r.project_no)));
  for (const r of (data ?? []) as { id: string; project_no: string; items: string[] | null; trust_project_id: string | null }[]) {
    if (!r.trust_project_id) {
      const p = byNo.get(norm(r.project_no));
      if (!p) continue;
      const { error: e } = await admin.from('board_partial_shipments').update({ trust_project_id: p.id }).eq('id', r.id).is('trust_project_id', null);
      if (!e) res.linked++;
      continue;
    }
    const p = byId.get(r.trust_project_id);
    if (!p || norm(p.projectNo) === norm(r.project_no)) continue;
    if (openNos.has(norm(p.projectNo))) continue;   // the new number has its own open shipment: leave both
    const items = remapItemKeys(r.items ?? [], r.project_no, p.projectNo);
    const { error: e } = await admin.from('board_partial_shipments')
      .update({ project_no: p.projectNo, items, updated_at: new Date().toISOString() }).eq('id', r.id).eq('project_no', r.project_no);
    if (e) continue;
    openNos.delete(norm(r.project_no)); openNos.add(norm(p.projectNo));
    res.moved++;
    await audit({ action: 'board.partial_followed_rename', resource: `project_no:${p.projectNo}`, oldValue: { id: r.id, projectNo: r.project_no, items: r.items }, newValue: { projectNo: p.projectNo, items } });
  }
  return res;
}
