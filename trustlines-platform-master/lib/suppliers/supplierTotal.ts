// Operations → Supplier Total (the Trust System's "Supplier Total" page, GM 2026-12-30): per vendor,
// what its production costs, what is paid, what is due now (REMAINING) and what comes later
// (FUTURE), in USD and TL, for Projects, Direct Order, Missing & Extra and Trust Stock. Browser-safe.
//
// Per item and per currency:
//   price     invoice when > 0, else PF
//   paid      paid 1 + paid 2
//   PF SIGNED + WAITING_PAYMENT          remaining = max(0, price × rule% − paid)
//                                        future    = price − price × rule% − max(0, paid − price × rule%)
//   PF SIGNED + goods ready / received / sent   remaining = price − paid, future = 0
//   anything else (unsigned, not ordered, ordered, hold…)  remaining = 0, future = price − paid
// so price = paid + remaining + future always holds; an overpayment stays negative, never clipped.
//
// GM decisions 2026-12-30 (differences from the Trust System):
//   · Trust Stock lines are a fourth row, for vendors that have stock.
//   · Payment rule: the first number in the text ("Advance 30%" → 30). No number → 0%, and the
//     item is listed in CHECK as "Payment rule unreadable".
//   · Vendors with no items (inactive ones included) are hidden unless asked for (the page's switch).
import { normalizeSign, normalizeStatus } from '@/lib/production/statuses';
import { toNumber } from '@/lib/production/boardModel';
import { DUE_ALL_STATUSES } from '@/lib/production/paymentsAccounting';

export type TotalSource = 'P' | 'DO' | 'ME' | 'ST';

export const SOURCE_LABEL: Record<TotalSource, string> = {
  P: 'Projects', DO: 'Direct Order', ME: 'Missing & Extra', ST: 'Trust Stock',
};
export const SOURCES: TotalSource[] = ['P', 'DO', 'ME', 'ST'];

/** One production or stock line, as the API reads it. */
export interface TotalItem {
  id: string;
  source: TotalSource;
  vendorId: string;
  /** Project number (P), case / project code (DO, ME), stock code (ST). */
  ref: string | null;
  /** Where the line opens: project id for P, else null. */
  projectId: string | null;
  pfCode: string | null;
  status: string | null;
  pfSignStatus: string | null;
  paymentRule: string | null;
  pfUsd: unknown; pfTl: unknown; invoice: unknown; invoiceTl: unknown;
  paidUsd1: unknown; paidUsd2: unknown; paidTl1: unknown; paidTl2: unknown;
}

export interface TotalVendor { id: string; code: string | null; name: string; active: boolean }

export interface Money {
  productionUsd: number; productionTl: number;
  paidUsd: number; paidTl: number;
  remainingUsd: number; remainingTl: number;
  futureUsd: number; futureTl: number;
}

export interface VendorTotal {
  id: string; code: string | null; name: string; active: boolean;
  rows: Partial<Record<TotalSource, Money>>;
  total: Money;
  itemCount: number;
}

export type IssueKind = 'OVERPAID' | 'PAID_WITHOUT_PRICE' | 'RULE_UNREADABLE';
export interface TotalIssue {
  itemId: string;
  source: TotalSource;
  ref: string | null;
  projectId: string | null;
  pfCode: string | null;
  vendorId: string;
  vendorCode: string | null;
  kind: IssueKind;
  currency: 'USD' | 'TL' | null;
  price: number;
  paid: number;
  /** The rule text, for RULE_UNREADABLE. */
  rule?: string;
}

export interface SupplierTotals {
  vendors: VendorTotal[];
  grand: Money;
  issues: TotalIssue[];
}

export const zeroMoney = (): Money => ({
  productionUsd: 0, productionTl: 0, paidUsd: 0, paidTl: 0,
  remainingUsd: 0, remainingTl: 0, futureUsd: 0, futureTl: 0,
});

const KEYS = Object.keys(zeroMoney()) as (keyof Money)[];
function add(into: Money, m: Money) { for (const k of KEYS) into[k] += m[k]; }

/** Payment rule → fraction. "30", "30%", "Advance 30%", "%30" → 0.3; empty → 0; no number → null. */
export function ruleFraction(rule: string | null | undefined): number | null {
  const text = String(rule ?? '').trim();
  if (!text) return 0;
  const m = text.match(/\d+(?:[.,]\d+)?/);
  if (!m) return null;
  return parseFloat(m[0].replace(',', '.')) / 100;
}

const TOL = 0.01;

/** One currency of one item: remaining / future from price, paid, status and rule. */
export function split(price: number, paid: number, signed: boolean, status: string, pct: number): { remaining: number; future: number } {
  if (signed && status === 'WAITING_PAYMENT') {
    const advance = price * pct;
    return { remaining: Math.max(0, advance - paid), future: price - advance - Math.max(0, paid - advance) };
  }
  if (signed && DUE_ALL_STATUSES.has(status)) return { remaining: price - paid, future: 0 };
  return { remaining: 0, future: price - paid };
}

export function itemMoney(it: TotalItem): { money: Money; ruleUnreadable: boolean } {
  const inv = toNumber(it.invoice), invTl = toNumber(it.invoiceTl);
  const priceUsd = inv > 0 ? inv : toNumber(it.pfUsd);
  const priceTl = invTl > 0 ? invTl : toNumber(it.pfTl);
  const paidUsd = toNumber(it.paidUsd1) + toNumber(it.paidUsd2);
  const paidTl = toNumber(it.paidTl1) + toNumber(it.paidTl2);
  const signed = normalizeSign(it.pfSignStatus) === 'SIGNED';
  const status = normalizeStatus(it.status);
  const frac = ruleFraction(it.paymentRule);
  const usd = split(priceUsd, paidUsd, signed, status, frac ?? 0);
  const tl = split(priceTl, paidTl, signed, status, frac ?? 0);
  return {
    money: {
      productionUsd: priceUsd, productionTl: priceTl, paidUsd, paidTl,
      remainingUsd: usd.remaining, remainingTl: tl.remaining, futureUsd: usd.future, futureTl: tl.future,
    },
    // Only matters where the rule is used: a signed item waiting for its advance.
    ruleUnreadable: frac == null && signed && status === 'WAITING_PAYMENT',
  };
}

/** YSM first, then by code (vendors without a code by name, last). */
export function vendorOrder(a: { code: string | null; name: string }, b: { code: string | null; name: string }): number {
  const ysm = (v: { code: string | null }) => (v.code ?? '').trim().toUpperCase() === 'YSM';
  if (ysm(a) !== ysm(b)) return ysm(a) ? -1 : 1;
  const ka = (a.code ?? '').trim(), kb = (b.code ?? '').trim();
  if (!!ka !== !!kb) return ka ? -1 : 1;
  return (ka || a.name).localeCompare(kb || b.name, 'en', { sensitivity: 'base', numeric: true });
}

export function computeSupplierTotals(vendors: TotalVendor[], items: TotalItem[]): SupplierTotals {
  const byId = new Map<string, VendorTotal>(vendors.map(v => [v.id, {
    id: v.id, code: v.code, name: v.name, active: v.active, rows: {}, total: zeroMoney(), itemCount: 0,
  }]));
  const grand = zeroMoney();
  const issues: TotalIssue[] = [];

  for (const it of items) {
    const v = byId.get(it.vendorId);
    if (!v) continue;
    const { money, ruleUnreadable } = itemMoney(it);
    const row = v.rows[it.source] ?? (v.rows[it.source] = zeroMoney());
    add(row, money); add(v.total, money); add(grand, money);
    v.itemCount += 1;

    const base = { itemId: it.id, source: it.source, ref: it.ref, projectId: it.projectId, pfCode: it.pfCode, vendorId: v.id, vendorCode: v.code };
    for (const [currency, price, paid] of [['USD', money.productionUsd, money.paidUsd], ['TL', money.productionTl, money.paidTl]] as const) {
      if (paid <= TOL) continue;
      if (price <= TOL) issues.push({ ...base, kind: 'PAID_WITHOUT_PRICE', currency, price, paid });
      else if (paid - price > TOL) issues.push({ ...base, kind: 'OVERPAID', currency, price, paid });
    }
    if (ruleUnreadable) {
      issues.push({ ...base, kind: 'RULE_UNREADABLE', currency: null, price: money.productionUsd || money.productionTl, paid: money.paidUsd || money.paidTl, rule: it.paymentRule ?? '' });
    }
  }

  const list = [...byId.values()].sort(vendorOrder);
  const order = new Map(list.map((v, i) => [v.id, i]));
  issues.sort((a, b) => (order.get(a.vendorId)! - order.get(b.vendorId)!) || SOURCES.indexOf(a.source) - SOURCES.indexOf(b.source) || String(a.ref ?? '').localeCompare(String(b.ref ?? ''), 'en', { numeric: true }));
  return { vendors: list, grand, issues };
}

/** A vendor with no items at all (hidden by default; GM 2026-12-30). */
export function isEmptyVendor(v: VendorTotal): boolean {
  return v.itemCount === 0;
}

export const ISSUE_LABEL: Record<IssueKind, (currency: 'USD' | 'TL' | null) => string> = {
  OVERPAID: () => 'Paid more than price',
  PAID_WITHOUT_PRICE: c => `Paid in ${c}, no ${c} price`,
  RULE_UNREADABLE: () => 'Payment rule unreadable',
};
