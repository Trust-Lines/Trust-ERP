'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import type { PartStatus, StockPart, TrustStock, TrustStockItem } from './types';
import type { PSection } from '@/lib/production/boardModel';

// Trust Stock lives in T-ERP's database (migration 195, /api/trust-stock), imported from the Trust
// System (lib/trust/stockSync.ts). This store holds what the page shows; every change is saved
// through the API at once and the page reloads from the server when one is refused.

// sections: the same lines as the Production Board's table shows them (the page's board).
// can: Roles page → Trust Stock switches (prices / edit / delete), as the server applies them.
export interface StockCan { prices: boolean; edit: boolean; delete: boolean }
const NONE: StockCan = { prices: false, edit: false, delete: false };
interface State { stocks: TrustStock[]; parts: Record<string, StockPart[]>; sections: PSection[]; can: StockCan; loaded: boolean; loading: boolean; error: string | null }
let state: State = { stocks: [], parts: {}, sections: [], can: NONE, loaded: false, loading: false, error: null };
const SERVER: State = { stocks: [], parts: {}, sections: [], can: NONE, loaded: false, loading: false, error: null };
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const put = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach(fn => fn()); };
export const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

async function api<T = Record<string, unknown>>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method, cache: 'no-store',
    ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok) throw new Error(data?.error ?? 'Could not reach the server');
  return data as T;
}

/** Load (again) from the server. */
export async function reloadTrustStock() {
  put({ loading: true });
  try {
    const d = await api<{ stocks: TrustStock[]; parts: Record<string, StockPart[]>; sections: PSection[]; can: StockCan }>('/api/trust-stock');
    put({ stocks: d.stocks, parts: d.parts, sections: d.sections, can: d.can ?? NONE, loaded: true, loading: false, error: null });
  } catch (e) {
    put({ loaded: true, loading: false, error: e instanceof Error ? e.message : 'Could not load Trust Stock' });
  }
}

/** A refused save: say why and show what the server has. */
function refused(e: unknown) {
  toast.error(e instanceof Error ? e.message : 'Could not save');
  void reloadTrustStock();
}

/** Import from the Trust System: what changed there comes in, T-ERP's own edits stay. */
export async function importFromTrust(): Promise<boolean> {
  try {
    const { report } = await api<{ report: { items: { written: number }; products: { written: number }; usages: { written: number }; vendorsMissing: string[] } }>('/api/trust-stock/import', 'POST');
    await reloadTrustStock();
    const n = report.items.written + report.products.written + report.usages.written;
    toast.success(n ? `Imported from the Trust System (${n} change${n === 1 ? '' : 's'})` : 'Already up to date with the Trust System', {
      description: report.vendorsMissing.length ? `Vendors not in Suppliers yet: ${report.vendorsMissing.join(', ')}` : undefined,
    });
    return true;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Import failed');
    return false;
  }
}

export function useTrustStocks() {
  const s = useSyncExternalStore(subscribe, () => state, () => SERVER);
  useEffect(() => { if (!state.loaded && !state.loading) void reloadTrustStock(); }, []);
  return {
    stocks: s.stocks, sections: s.sections, can: s.can, loaded: s.loaded, loading: s.loading, error: s.error,
    addStock: async (code: string) => {
      try {
        await api('/api/trust-stock/groups', 'POST', { code });
        await reloadTrustStock();
      } catch (e) { refused(e); }
    },
  };
}

/**
 * A stock's code split for the tile: "STOCK-TR-04" and "TR-04" both show as STOCK / TR-04, so the
 * word isn't doubled when the Trust System's code already carries it.
 */
export function stockTile(code: string): { head: string; rest: string } {
  const rest = code.trim().replace(/^stock[\s_-]*/i, '');
  return { head: 'STOCK', rest: rest || code.trim() };
}

/**
 * Depth / width / height written in a product description, e.g.
 * "CABINET … ( D=32.5"-W=40"-H=32.75")" or "(D=12"- W=48"- H=36,75")". Missing ones stay ''.
 */
export function dimsFromText(text: string): { depth: string; width: string; height: string } {
  const one = (k: string) => {
    const m = text.match(new RegExp(`(?:^|[^A-Za-z])${k}\\s*[=:]\\s*(\\d+(?:[.,]\\d+)?)\\s*("|''|”|in\\b|cm\\b|mm\\b)?`, 'i'));
    if (!m) return '';
    const unit = m[2] === "''" || m[2] === '”' ? '"' : (m[2] ?? '');
    return `${m[1].replace(',', '.')}${unit}`;
  };
  return { depth: one('D'), width: one('W'), height: one('H') };
}

// ── Money / totals ─────────────────────────────────────────────────────────────────────────
const fmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usd = (n: number) => `$ ${fmt.format(n || 0)}`;
export const tl = (n: number) => `₺ ${fmt.format(n || 0)}`;

export function fmtDay(iso: string | null) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return y && m && d ? `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}` : iso;
}

export const remainingUsd = (i: TrustStockItem) => i.pfUsd - i.paid1Usd - i.paid2Usd;
export const remainingTl = (i: TrustStockItem) => i.pfTl - i.paid1Tl - i.paid2Tl;

export type AmountKey =
  | 'pfUsd' | 'pfTl' | 'invUsd' | 'invTl'
  | 'paid1Usd' | 'paid2Usd' | 'paid1Tl' | 'paid2Tl'
  | 'remainingUsd' | 'remainingTl' | 'notOrderedUsd' | 'notOrderedTl';

export function amount(i: TrustStockItem, key: AmountKey) {
  if (key === 'remainingUsd') return remainingUsd(i);
  if (key === 'remainingTl') return remainingTl(i);
  return i[key];
}

export const sum = (items: TrustStockItem[], key: AmountKey) => items.reduce((t, i) => t + (amount(i, key) || 0), 0);

const typing = new Map<string, { patch: Partial<StockPart>; timer: ReturnType<typeof setTimeout> }>();

export function useStockParts() {
  const s = useSyncExternalStore(subscribe, () => state, () => SERVER);
  const setLine = (lineId: string, list: StockPart[]) => put({ parts: { ...state.parts, [lineId]: list } });
  return {
    parts: s.parts,
    /** A new product (id not on the line yet) is added, an existing one changed. */
    savePart: async (lineId: string, part: StockPart) => {
      const list = state.parts[lineId] ?? [];
      const existing = list.find(p => p.id === part.id);
      try {
        if (existing) {
          setLine(lineId, list.map(p => (p.id === part.id ? part : p)));
          await api(`/api/trust-stock/products/${part.id}`, 'PATCH', part);
        } else {
          const { parts } = await api<{ parts: StockPart[] }>('/api/trust-stock/products', 'POST', { itemId: lineId, parts: [part] });
          setLine(lineId, [...(state.parts[lineId] ?? []), ...parts]);
        }
      } catch (e) { refused(e); }
    },
    /** Typed in place: shown at once, saved once typing pauses. */
    patchPart: (lineId: string, id: string, patch: Partial<StockPart>) => {
      setLine(lineId, (state.parts[lineId] ?? []).map(p => (p.id === id ? { ...p, ...patch } : p)));
      const t = typing.get(id);
      if (t) clearTimeout(t.timer);
      const merged = { ...t?.patch, ...patch };
      typing.set(id, { patch: merged, timer: setTimeout(() => {
        typing.delete(id);
        api(`/api/trust-stock/products/${id}`, 'PATCH', merged).catch(refused);
      }, 600) });
    },
    removePart: async (lineId: string, id: string) => {
      setLine(lineId, (state.parts[lineId] ?? []).filter(p => p.id !== id));
      try { await api(`/api/trust-stock/products/${id}`, 'DELETE'); } catch (e) { refused(e); }
    },
  };
}

// ── Stock maths (the Trust System's rules: base = target stock, reorder point = reorderAt % of it) ──
export const onHand = (p: StockPart) => Math.max(0, (p.received ?? 0) - p.taken + p.returned);
export const available = (p: StockPart) => Math.max(0, onHand(p) - p.reserved);
export const used = (p: StockPart) => Math.max(0, p.taken - p.returned);
const base = (p: StockPart) => p.target || p.received || 0;
/** Available as a share of the target stock (or of what was received when there is no target). */
export const remainingPct = (p: StockPart) => (p.received != null && base(p) ? Math.round((available(p) / base(p)) * 100) : 0);
/** Pieces at which to reorder: reorderAt % of the target. */
export const reorderPcs = (p: StockPart) => Math.floor((base(p) * p.reorderAt) / 100);

export function partStatus(p: StockPart): PartStatus {
  if (p.received == null) return 'pending';
  if (available(p) <= 0) return 'out';
  const pct = base(p) ? available(p) / base(p) : 0;
  const r = p.reorderAt / 100;
  if (pct <= r) return 'reorder';
  if (pct <= 2 * r) return 'watch';
  return 'healthy';
}
/** Quantity to order to get back to target, once at or below the reorder point. */
export const toOrder = (p: StockPart) => {
  const st = partStatus(p);
  return st === 'reorder' || st === 'out' ? Math.max(0, (p.target || p.ordered) - available(p)) : 0;
};
