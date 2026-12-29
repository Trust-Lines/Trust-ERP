// Operations → Reports: printable A4 reports built from the Production Board's rows (Projects,
// Missing & Extra, Direct Orders) — the Trust System "Reports" page, rule for rule.
//
//   • A row is in a report when its status is one of the report's statuses.
//   • Rows without a PF code are in (PF CODE shows "-"); rows without a type are empty placeholders
//     and never are. Rows whose supplier isn't known yet are in, under their own supplier.
//   • Price = invoice when one is entered, else the PF price (per currency). Paid = the two paid
//     fields of that currency. Fully paid → green + paid amount; otherwise red + what is left.
//
// Pure functions: the API (/api/production/reports) sends the rows, the page filters and prints.

import { TYPE_ORDER } from './boardModel';

export type ReportSource = 'P' | 'ME' | 'DO';

/** One board row as the reports API sends it (money only to roles that may see it). */
export interface ReportEntry {
  source: ReportSource;
  projectNo: string;
  /** Projects only — PF Groups refer to projects. */
  projectId: string | null;
  /** "2027:FIRST_HALF" or "UNASSIGNED" (the project's / case's year + half). */
  half: string;
  type: string | null;
  pfCode: string | null;
  orderType: string | null;
  status: string;
  std: string | null;
  /** "MAD - MADOSAN", or "—" when no supplier is set. */
  supplier: string;
  pfUsd: number; pfTl: number; invoice: number; invoiceTl: number;
  paidUsd1: number; paidUsd2: number; paidTl1: number; paidTl2: number;
}

export interface ReportTemplate {
  key: string;
  label: string;
  statuses: string[];
  color: string;
  /** Several statuses: a STATUS column and a per-status picker (single report only). */
  statusOptions?: string[];
}

export const REPORT_TEMPLATES: ReportTemplate[] = [
  { key: 'to_order', label: 'To Order', statuses: ['TO_ORDER'], color: '#b91c1c' },
  { key: 'in_production', label: 'Ordered', statuses: ['ORDERED', 'WAITING_PAYMENT', 'ASSEMBLY'], color: '#16a34a' },
  { key: 'new_orders', label: 'Not Ordered', statuses: ['NOT_ORDERED', 'BOOKS_IN_PROGRESS'], color: '#f59e0b', statusOptions: ['NOT_ORDERED', 'BOOKS_IN_PROGRESS'] },
  { key: 'on_hold', label: 'On Hold', statuses: ['HOLD_T', 'HOLD_PM', 'HOLD_BOOKS'], color: '#dc2626', statusOptions: ['HOLD_T', 'HOLD_PM', 'HOLD_BOOKS'] },
  { key: 'received_sent', label: 'Received and Sent', statuses: ['READY_TO_RECEIVE', 'RECEIVED', 'READY', 'SENT_TO_TLINES', 'PARTIAL_SENT', 'SENT'], color: '#15803d' },
];

export const NO_SUPPLIER = '—';

export interface Payment { hasPrice: boolean; fullyPaid: boolean; text: string; paidUsd: number; paidTl: number; remUsd: number; remTl: number }

export interface ReportRow {
  source: ReportSource;
  projectNo: string;
  projectId: string | null;
  supplier: string;
  type: string;
  pfCode: string;
  orderType: string;
  status: string;
  priceText: string; priceUsd: number; priceTl: number;
  invoiceText: string; invoiceUsd: number; invoiceTl: number;
  orderedDate: string;
  payment: Payment;
}

export interface ReportFilters {
  templates: string[];
  /** Sub-statuses (single report with statusOptions only); [] = all. */
  statuses: string[];
  sources: ReportSource[];
  types: string[];
  halves: string[];
  suppliers: string[];
  groupMode: 'project' | 'supplier' | 'group';
  payment: '' | 'paid' | 'unpaid';
}

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
export const moneyText = (cur: '$' | '₺', v: number) => cur + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function oneCurrency(usd: number, tl: number) {
  if (usd > 0) return { text: moneyText('$', usd), usd, tl: 0 };
  if (tl > 0) return { text: moneyText('₺', tl), usd: 0, tl };
  return { text: '-', usd: 0, tl: 0 };
}

/** "$1,200.00 · ₺8,100.00" (zero currencies left out; "-" when both are zero). */
export function totalText(usd: number, tl: number): string {
  const parts: string[] = [];
  if (usd > 0.001) parts.push(moneyText('$', usd));
  if (tl > 0.001) parts.push(moneyText('₺', tl));
  return parts.length ? parts.join('  ·  ') : '-';
}

export function paymentFor(e: Pick<ReportEntry, 'pfUsd' | 'pfTl' | 'invoice' | 'invoiceTl' | 'paidUsd1' | 'paidUsd2' | 'paidTl1' | 'paidTl2'>): Payment {
  const usdBase = n(e.invoice) > 0 ? n(e.invoice) : n(e.pfUsd);
  const tlBase = n(e.invoiceTl) > 0 ? n(e.invoiceTl) : n(e.pfTl);
  const zero = { paidUsd: 0, paidTl: 0, remUsd: 0, remTl: 0 };
  let base = 0; let cur: '$' | '₺' = '$'; let paid = 0;
  if (usdBase > 0) { base = usdBase; paid = n(e.paidUsd1) + n(e.paidUsd2); }
  else if (tlBase > 0) { base = tlBase; cur = '₺'; paid = n(e.paidTl1) + n(e.paidTl2); }
  if (!(base > 0)) return { hasPrice: false, fullyPaid: false, text: '-', ...zero };
  const remaining = Math.max(0, base - paid);
  const fullyPaid = paid >= base - 0.001;
  const usd = cur === '$';
  return {
    hasPrice: true, fullyPaid, text: moneyText(cur, fullyPaid ? paid : remaining),
    paidUsd: usd ? paid : 0, paidTl: usd ? 0 : paid, remUsd: usd ? remaining : 0, remTl: usd ? 0 : remaining,
  };
}

/** A row with no type is an empty placeholder — never in a report. A missing PF code is fine. */
export const isReportable = (e: Pick<ReportEntry, 'type'>) => !!e.type?.trim() && e.type.trim().toLowerCase() !== 'unknown';

export const typeIndex = (t: string) => { const i = TYPE_ORDER.indexOf(t); return i === -1 ? 999 : i; };
export function sortTypes(types: Iterable<string>): string[] {
  return [...types].sort((a, b) => typeIndex(a) - typeIndex(b) || a.localeCompare(b));
}

/** dd/mm/yyyy, or "-". */
export function dmy(d: string | null | undefined): string {
  const m = String(d ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '-';
}

export const halfLabel = (t: string) => (t === 'UNASSIGNED' ? 'Unassigned' : `${t.split(':')[0]} ${t.endsWith('FIRST_HALF') ? 'First Half' : 'Second Half'}`);

/** Rows of one report, every filter applied, sorted by project no. → type → PF code. */
export function collectRows(entries: ReportEntry[], tmpl: ReportTemplate, f: ReportFilters): ReportRow[] {
  const single = f.templates.length === 1;
  const narrowed = single && !!tmpl.statusOptions && f.statuses.length > 0;
  const statuses = new Set(narrowed ? tmpl.statuses.filter(s => f.statuses.includes(s)) : tmpl.statuses);
  const rows: ReportRow[] = [];
  for (const e of entries) {
    if (!f.sources.includes(e.source)) continue;
    if (f.halves.length && !f.halves.includes(e.half)) continue;
    if (!statuses.has(e.status)) continue;
    if (!isReportable(e)) continue;
    const type = e.type!.trim();
    if (f.types.length && !f.types.includes(type)) continue;
    if (f.suppliers.length && !f.suppliers.includes(e.supplier)) continue;
    const payment = paymentFor(e);
    if (f.groupMode === 'supplier' && f.payment === 'paid' && !payment.fullyPaid) continue;
    if (f.groupMode === 'supplier' && f.payment === 'unpaid' && !(payment.hasPrice && !payment.fullyPaid)) continue;
    const price = oneCurrency(n(e.pfUsd), n(e.pfTl));
    const inv = oneCurrency(n(e.invoice), n(e.invoiceTl));
    rows.push({
      source: e.source, projectNo: e.projectNo, projectId: e.projectId, supplier: e.supplier || NO_SUPPLIER, type,
      pfCode: e.pfCode?.trim() || '', orderType: e.orderType || '', status: e.status,
      priceText: price.text, priceUsd: price.usd, priceTl: price.tl,
      invoiceText: inv.text, invoiceUsd: inv.usd, invoiceTl: inv.tl,
      orderedDate: dmy(e.std), payment,
    });
  }
  rows.sort((a, b) => a.projectNo.localeCompare(b.projectNo, undefined, { numeric: true })
    || typeIndex(a.type) - typeIndex(b.type) || a.pfCode.localeCompare(b.pfCode));
  return rows;
}

export interface PfGroupLite { id: string; number: number; members: { rank: number; projectId: string; projectCode: string; type: string }[] }

export interface Totals { priceUsd: number; priceTl: number; invoiceUsd: number; invoiceTl: number; paidUsd: number; paidTl: number; remUsd: number; remTl: number }

export interface BuiltReport {
  template: ReportTemplate;
  rows: ReportRow[];
  byProject: { projectNo: string; total: number; types: { type: string; rows: ReportRow[] }[] }[];
  bySupplier: { supplier: string; rows: ReportRow[] }[];
  byGroup: { id: string; number: number; tiers: { rank: number; members: { projectNo: string; type: string; rows: ReportRow[] }[] }[] }[];
  shownRowCount: number;
  totals: Totals;
}

/** Groupings and totals of a report's rows (all of them, or one supplier's share). */
export function summarize(template: ReportTemplate, rows: ReportRow[], groupMode: ReportFilters['groupMode'], groups: PfGroupLite[]): BuiltReport {
  const byProject: BuiltReport['byProject'] = [];
  for (const r of rows) {
    let g = byProject.find(x => x.projectNo === r.projectNo);
    if (!g) { g = { projectNo: r.projectNo, total: 0, types: [] }; byProject.push(g); }
    g.total++;
    let t = g.types.find(x => x.type === r.type);
    if (!t) { t = { type: r.type, rows: [] }; g.types.push(t); }
    t.rows.push(r);
  }

  const bySupplier: BuiltReport['bySupplier'] = [];
  for (const r of rows) {
    let g = bySupplier.find(x => x.supplier === r.supplier);
    if (!g) { g = { supplier: r.supplier, rows: [] }; bySupplier.push(g); }
    g.rows.push(r);
  }
  for (const g of bySupplier) g.rows.sort((a, b) => typeIndex(a.type) - typeIndex(b.type) || a.pfCode.localeCompare(b.pfCode));
  bySupplier.sort((a, b) => a.supplier.localeCompare(b.supplier));

  // PF Groups (Projects only): group → rank → member (project + type) → its rows.
  const byGroup: BuiltReport['byGroup'] = groups.map(g => {
    const ranks = [...new Set(g.members.map(m => m.rank))].sort((a, b) => a - b);
    const tiers = ranks.map(rank => ({
      rank,
      members: g.members.filter(m => m.rank === rank)
        .map(m => ({ projectNo: m.projectCode, type: m.type, rows: rows.filter(r => r.source === 'P' && r.projectId === m.projectId && r.type === m.type) }))
        .filter(m => m.rows.length > 0),
    })).filter(t => t.members.length > 0);
    return { id: g.id, number: g.number, tiers };
  }).filter(g => g.tiers.length > 0).sort((a, b) => a.number - b.number);

  const counted = groupMode === 'group' ? [...new Set(byGroup.flatMap(g => g.tiers.flatMap(t => t.members.flatMap(m => m.rows))))] : rows;
  const totals: Totals = { priceUsd: 0, priceTl: 0, invoiceUsd: 0, invoiceTl: 0, paidUsd: 0, paidTl: 0, remUsd: 0, remTl: 0 };
  for (const r of counted) {
    totals.priceUsd += r.priceUsd; totals.priceTl += r.priceTl;
    totals.invoiceUsd += r.invoiceUsd; totals.invoiceTl += r.invoiceTl;
    totals.paidUsd += r.payment.paidUsd; totals.paidTl += r.payment.paidTl;
    totals.remUsd += r.payment.remUsd; totals.remTl += r.payment.remTl;
  }
  return { template, rows, byProject, bySupplier, byGroup, shownRowCount: counted.length, totals };
}

/** One block per supplier (A→Z, rows without a supplier last), each holding its share of every report. */
export function supplierBlocks(reports: BuiltReport[], groups: PfGroupLite[]): { supplier: string; reports: BuiltReport[] }[] {
  const names = new Set<string>();
  for (const r of reports) for (const row of r.rows) names.add(row.supplier);
  const sorted = [...names].sort((a, b) => (a === NO_SUPPLIER ? 1 : b === NO_SUPPLIER ? -1 : a.localeCompare(b)));
  return sorted.map(supplier => ({
    supplier,
    reports: reports.map(r => summarize(r.template, r.rows.filter(x => x.supplier === supplier), 'project', groups)).filter(r => r.shownRowCount > 0),
  }));
}

/** Values the pickers offer: only what the selected reports and sources hold. */
export function available(entries: ReportEntry[], f: Pick<ReportFilters, 'templates' | 'sources'>) {
  const statuses = new Set(REPORT_TEMPLATES.filter(t => f.templates.includes(t.key)).flatMap(t => t.statuses));
  const types = new Set<string>(); const suppliers = new Set<string>(); const halves = new Set<string>();
  for (const e of entries) {
    if (!f.sources.includes(e.source)) continue;
    halves.add(e.half);
    if (!statuses.has(e.status) || !isReportable(e)) continue;
    types.add(e.type!.trim());
    if (e.supplier && e.supplier !== NO_SUPPLIER) suppliers.add(e.supplier);
  }
  const h = [...halves].filter(x => x !== 'UNASSIGNED').sort();
  return {
    types: sortTypes(types),
    suppliers: [...suppliers].sort((a, b) => a.localeCompare(b)),
    halves: halves.has('UNASSIGNED') ? [...h, 'UNASSIGNED'] : h,
  };
}

/** How many rows of the single report have each of its sub-statuses (the chips' counts). */
export function statusCounts(entries: ReportEntry[], tmpl: ReportTemplate, f: ReportFilters): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of collectRows(entries, tmpl, { ...f, statuses: [] })) out[r.status] = (out[r.status] ?? 0) + 1;
  return out;
}
