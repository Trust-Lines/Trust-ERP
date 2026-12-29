'use client';

import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Printer, RefreshCw } from 'lucide-react';
import { PageCrumbs } from '@/components/platform/shared/PageCrumbs';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
import { MultiFilter } from '@/components/platform/production/MultiFilter';
import { cn } from '@/lib/utils';
import { statusStyle } from '@/lib/production/statuses';
import {
  REPORT_TEMPLATES, NO_SUPPLIER, available, collectRows, halfLabel, moneyText, statusCounts, summarize, supplierBlocks, totalText,
  type BuiltReport, type PfGroupLite, type ReportEntry, type ReportFilters, type ReportSource,
} from '@/lib/production/reports';

const SOURCES: { value: ReportSource; label: string }[] = [
  { value: 'P', label: 'Projects' }, { value: 'ME', label: 'Missing & Extra' }, { value: 'DO', label: 'Direct Order' },
];
const ORIENT_KEY = 'reports.orientation';
const todayDmy = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; };
const statusLabel = (s: string) => statusStyle(s).label;

/** A row of toggle buttons (one or many picked). */
function Toggle<T extends string>({ label, options, value, onPick, multi }: {
  label: string; options: { value: T; label: string }[]; value: T[]; onPick: (v: T) => void; multi?: boolean;
}) {
  return (
    <div role={multi ? 'group' : 'radiogroup'} aria-label={label} className="flex items-center gap-2">
      <span className="text-[12px] font-medium text-ui-text-secondary">{label}</span>
      <div className="inline-flex overflow-hidden rounded-[6px] border border-ui-input-border">
        {options.map(o => {
          const on = value.includes(o.value);
          return (
            <button key={o.value} type="button" onClick={() => onPick(o.value)}
              role={multi ? undefined : 'radio'} aria-checked={multi ? undefined : on} aria-pressed={multi ? on : undefined}
              className={cn('h-8 cursor-pointer border-0 border-l border-ui-input-border px-3 text-[12px] first:border-l-0',
                on ? 'bg-[var(--color-secondary-700)] font-semibold text-white dark:bg-ui-heading dark:text-ui-page-bg' : 'bg-ui-input-bg font-medium text-ui-body hover:bg-ui-hover-bg')}>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
      <Checkbox checked={checked} onCheckedChange={v => onChange(!!v)} /> {label}
    </label>
  );
}

export function ReportsClient() {
  const [entries, setEntries] = useState<ReportEntry[] | null>(null);
  const [groups, setGroups] = useState<PfGroupLite[]>([]);
  const [can, setCan] = useState({ money: false, payment: false });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [templates, setTemplates] = useState<string[]>(['on_hold']);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [sources, setSources] = useState<ReportSource[]>(['P', 'ME', 'DO']);
  const [types, setTypes] = useState<Set<string>>(new Set());
  const [halves, setHalves] = useState<Set<string>>(new Set());
  const [suppliers, setSuppliers] = useState<Set<string>>(new Set());
  const [groupMode, setGroupMode] = useState<ReportFilters['groupMode']>('project');
  const [layout, setLayout] = useState<'bySupplier' | 'mixed'>('bySupplier');
  const [payment, setPayment] = useState<'' | 'paid' | 'unpaid'>('');
  const [showPrice, setShowPrice] = useState(true);
  const [showInvoice, setShowInvoice] = useState(true);
  const [showDate, setShowDate] = useState(true);
  const [showPayment, setShowPayment] = useState(true);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');

  async function load() {
    setLoading(true); setError('');
    try {
      const r = await fetch('/api/production/reports', { cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Could not load the reports (${r.status})`);
      setEntries(j.entries ?? []); setGroups(j.groups ?? []); setCan(j.can ?? { money: false, payment: false });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the reports');
    } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => { try { if (localStorage.getItem(ORIENT_KEY) === 'landscape') setOrientation('landscape'); } catch { /* private mode */ } }, []);
  useEffect(() => { try { localStorage.setItem(ORIENT_KEY, orientation); } catch { /* private mode */ } }, [orientation]);

  const priceOn = can.money && showPrice;
  const invoiceOn = can.money && showInvoice;
  const paymentOn = can.payment && showPayment && groupMode === 'supplier';
  const single = templates.length === 1;
  const singleTmpl = single ? REPORT_TEMPLATES.find(t => t.key === templates[0])! : null;

  const avail = useMemo(() => available(entries ?? [], { templates, sources }), [entries, templates, sources]);
  // Picks that no longer exist (other report / sources) fall away.
  useEffect(() => { setTypes(prev => { const k = [...prev].filter(t => avail.types.includes(t)); return k.length === prev.size ? prev : new Set(k); }); }, [avail.types]);
  useEffect(() => { setHalves(prev => { const k = [...prev].filter(t => avail.halves.includes(t)); return k.length === prev.size ? prev : new Set(k); }); }, [avail.halves]);
  useEffect(() => { setStatuses([]); }, [templates]);
  useEffect(() => { if (groupMode !== 'supplier') setPayment(''); }, [groupMode]);

  const filters: ReportFilters = useMemo(() => ({
    templates, statuses, sources, types: [...types], halves: [...halves], suppliers: [...suppliers], groupMode, payment,
  }), [templates, statuses, sources, types, halves, suppliers, groupMode, payment]);

  const reports = useMemo(() => REPORT_TEMPLATES.filter(t => templates.includes(t.key))
    .map(t => summarize(t, collectRows(entries ?? [], t, filters), groupMode, groups)), [entries, templates, filters, groupMode, groups]);
  const useBlocks = groupMode === 'project' && layout === 'bySupplier' && suppliers.size !== 1;
  const blocks = useMemo(() => (useBlocks ? supplierBlocks(reports, groups) : []), [useBlocks, reports, groups]);
  const totalRows = reports.reduce((n, r) => n + r.shownRowCount, 0);
  const counts = useMemo(() => (singleTmpl?.statusOptions ? statusCounts(entries ?? [], singleTmpl, filters) : {}), [entries, singleTmpl, filters]);

  const toggleTemplate = (key: string) => setTemplates(prev => {
    if (prev.includes(key)) return prev.length === 1 ? prev : prev.filter(k => k !== key);
    return REPORT_TEMPLATES.map(t => t.key).filter(k => k === key || prev.includes(k));
  });
  const toggleSource = (s: ReportSource) => setSources(prev => (prev.includes(s) ? (prev.length === 1 ? prev : prev.filter(x => x !== s)) : SOURCES.map(o => o.value).filter(v => v === s || prev.includes(v))));
  const headerTypes = (types.size ? [...types] : avail.types).map(t => t.toUpperCase()).join(' | ') || 'ALL TYPES';
  const oneSupplier = suppliers.size === 1 ? [...suppliers][0] : '';

  // ── One report section: coloured band + table ──
  const section = (r: BuiltReport, key: string, style: CSSProperties | undefined, supplierLabel: string) => {
    const statusCol = !!r.template.statusOptions;
    const chip = (text: string) => <span className="rounded-[4px] bg-white/20 px-2.5 py-[3px] text-[12px] font-semibold">{text}</span>;
    const dataCols = (statusCol ? 1 : 0) + (showDate ? 1 : 0);
    const statusCell = (s: string) => {
      const st = statusStyle(s);
      return <td style={{ background: st.bg, color: st.fg }} className="text-[11px] font-bold">{st.label}</td>;
    };
    return (
      <div key={key} className="report-section" style={style}>
        <div className="mt-3.5 flex items-center justify-between gap-3 rounded-[4px] px-4 py-2.5 text-white" style={{ background: r.template.color }}>
          <span className="text-[16px] font-extrabold tracking-[.5px]">{r.template.label}</span>
          <span className="flex flex-wrap justify-end gap-2">
            {single && statusCol && statuses.length > 0 && chip(statuses.map(statusLabel).join(' · '))}
            {halves.size > 0 && chip([...halves].map(halfLabel).join(' · '))}
            {types.size > 0 && chip(`Type: ${[...types].join(' · ')}`)}
            {supplierLabel && chip(`Supplier: ${supplierLabel === NO_SUPPLIER ? 'No supplier' : supplierLabel}`)}
            {groupMode === 'supplier' && payment && chip(payment === 'paid' ? 'Paid' : 'Unpaid')}
          </span>
        </div>

        {groupMode === 'project' && (
          <table className="report-table mt-3.5">
            <thead><tr>
              <th>PROJECT No.</th><th>TYPE</th><th>PF CODE</th><th>ORDER TYPE</th>
              {statusCol && <th>STATUS</th>}{showDate && <th>ORDERED DATE</th>}
              {priceOn && <th>PF PRICE</th>}{invoiceOn && <th>INVOICE PRICE</th>}
            </tr></thead>
            <tbody>
              {r.byProject.length === 0 && <tr><td colSpan={4 + dataCols + (priceOn ? 1 : 0) + (invoiceOn ? 1 : 0)} className="empty">No records for this status.</td></tr>}
              {r.byProject.map(g => g.types.map((t, ti) => t.rows.map((row, ri) => (
                <tr key={`${g.projectNo}-${t.type}-${ri}-${row.pfCode}`}>
                  {ti === 0 && ri === 0 && <td className="projno" rowSpan={g.total}>{g.projectNo}</td>}
                  {ri === 0 && <td className="type" rowSpan={t.rows.length}>{t.type}</td>}
                  <td className="left">{row.pfCode || '-'}</td>
                  <td>{row.orderType || '-'}</td>
                  {statusCol && statusCell(row.status)}
                  {showDate && <td>{row.orderedDate}</td>}
                  {priceOn && <td className="money">{row.priceText}</td>}
                  {invoiceOn && <td className="money">{row.invoiceText}</td>}
                </tr>
              ))))}
            </tbody>
            {(priceOn || invoiceOn) && r.byProject.length > 0 && (
              <tfoot><tr className="total">
                <td className="left" colSpan={4 + dataCols}>TOTAL</td>
                {priceOn && <td>{totalText(r.totals.priceUsd, r.totals.priceTl)}</td>}
                {invoiceOn && <td>{totalText(r.totals.invoiceUsd, r.totals.invoiceTl)}</td>}
              </tr></tfoot>
            )}
          </table>
        )}

        {groupMode === 'supplier' && (
          <table className="report-table mt-3.5">
            <thead><tr>
              <th>SUPPLIER</th><th>PF CODE</th><th>TYPE</th>
              {statusCol && <th>STATUS</th>}{showDate && <th>ORDERED DATE</th>}
              {priceOn && <th>PF PRICE</th>}{invoiceOn && <th>INVOICE PRICE</th>}{paymentOn && <th>PAYMENT</th>}
            </tr></thead>
            <tbody>
              {r.bySupplier.length === 0 && <tr><td colSpan={3 + dataCols + (priceOn ? 1 : 0) + (invoiceOn ? 1 : 0) + (paymentOn ? 1 : 0)} className="empty">No records for this status.</td></tr>}
              {r.bySupplier.map(g => g.rows.map((row, ri) => (
                <tr key={`${g.supplier}-${ri}-${row.pfCode}`}>
                  {ri === 0 && <td className="supplier" rowSpan={g.rows.length}>{g.supplier === NO_SUPPLIER ? 'No supplier' : g.supplier}</td>}
                  <td className="left">{row.pfCode || '-'}</td>
                  <td>{row.type}</td>
                  {statusCol && statusCell(row.status)}
                  {showDate && <td>{row.orderedDate}</td>}
                  {priceOn && <td className="money">{row.priceText}</td>}
                  {invoiceOn && <td className="money">{row.invoiceText}</td>}
                  {paymentOn && <td className={row.payment.hasPrice ? (row.payment.fullyPaid ? 'paid' : 'unpaid') : ''}>{row.payment.text}</td>}
                </tr>
              )))}
            </tbody>
            {r.bySupplier.length > 0 && (priceOn || invoiceOn || paymentOn) && (
              <tfoot><tr className="total">
                <td className="left" colSpan={3 + dataCols}>TOTAL</td>
                {priceOn && <td>{totalText(r.totals.priceUsd, r.totals.priceTl)}</td>}
                {invoiceOn && <td>{totalText(r.totals.invoiceUsd, r.totals.invoiceTl)}</td>}
                {paymentOn && <td><div>Paid: {totalText(r.totals.paidUsd, r.totals.paidTl)}</div><div>Due: {totalText(r.totals.remUsd, r.totals.remTl)}</div></td>}
              </tr></tfoot>
            )}
          </table>
        )}

        {groupMode === 'group' && (
          <table className="report-table mt-3.5">
            <thead><tr>
              <th>GROUP</th><th>RANK</th><th>PROJECT No.</th><th>TYPE</th><th>PF CODE</th><th>ORDER TYPE</th>
              {statusCol && <th>STATUS</th>}{showDate && <th>ORDERED DATE</th>}
              {priceOn && <th>PF PRICE</th>}{invoiceOn && <th>INVOICE PRICE</th>}
            </tr></thead>
            <tbody>
              {r.byGroup.length === 0 && (
                <tr><td colSpan={6 + dataCols + (priceOn ? 1 : 0) + (invoiceOn ? 1 : 0)} className="empty">
                  {r.rows.length ? `None of the ${r.rows.length} rows in this report belong to a PF Group yet. Add types to a group on the Production Board (right-click a project number).` : 'No grouped records for this status.'}
                </td></tr>
              )}
              {r.byGroup.map(g => {
                const gCount = g.tiers.reduce((a, t) => a + t.members.reduce((b, m) => b + m.rows.length, 0), 0);
                return g.tiers.map((tier, tIdx) => {
                  const tCount = tier.members.reduce((b, m) => b + m.rows.length, 0);
                  return tier.members.map((mem, mIdx) => mem.rows.map((row, ri) => (
                    <tr key={`${g.id}-${tier.rank}-${mem.projectNo}-${mem.type}-${ri}`}>
                      {tIdx === 0 && mIdx === 0 && ri === 0 && <td className="projno" rowSpan={gCount}>Group {g.number}</td>}
                      {mIdx === 0 && ri === 0 && <td className="type" rowSpan={tCount}>{tier.rank}</td>}
                      {ri === 0 && <><td className="type" rowSpan={mem.rows.length}>{mem.projectNo}</td><td className="type" rowSpan={mem.rows.length}>{mem.type}</td></>}
                      <td className="left">{row.pfCode || '-'}</td>
                      <td>{row.orderType || '-'}</td>
                      {statusCol && statusCell(row.status)}
                      {showDate && <td>{row.orderedDate}</td>}
                      {priceOn && <td className="money">{row.priceText}</td>}
                      {invoiceOn && <td className="money">{row.invoiceText}</td>}
                    </tr>
                  )));
                });
              })}
            </tbody>
            {(priceOn || invoiceOn) && r.byGroup.length > 0 && (
              <tfoot><tr className="total">
                <td className="left" colSpan={6 + dataCols}>TOTAL</td>
                {priceOn && <td>{totalText(r.totals.priceUsd, r.totals.priceTl)}</td>}
                {invoiceOn && <td>{totalText(r.totals.invoiceUsd, r.totals.invoiceTl)}</td>}
              </tr></tfoot>
            )}
          </table>
        )}
      </div>
    );
  };

  const PAGE_BREAK: CSSProperties = { breakBefore: 'page', marginTop: 28 };
  const SAME_PAGE: CSSProperties = { marginTop: 28 };
  const grand = !single ? reports.filter(r => r.shownRowCount > 0).reduce((a, r) => ({
    priceUsd: a.priceUsd + r.totals.priceUsd, priceTl: a.priceTl + r.totals.priceTl,
    invoiceUsd: a.invoiceUsd + r.totals.invoiceUsd, invoiceTl: a.invoiceTl + r.totals.invoiceTl,
    paidUsd: a.paidUsd + r.totals.paidUsd, paidTl: a.paidTl + r.totals.paidTl, remUsd: a.remUsd + r.totals.remUsd, remTl: a.remTl + r.totals.remTl,
  }), { priceUsd: 0, priceTl: 0, invoiceUsd: 0, invoiceTl: 0, paidUsd: 0, paidTl: 0, remUsd: 0, remTl: 0 }) : null;

  return (
    <div className="full-bleed-page reports-page flex w-full flex-col gap-6" style={{ padding: 28, boxSizing: 'border-box' }}>
      <style>{`
        .report-sheet, .report-sheet * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        @media print {
          @page { size: A4 ${orientation}; margin: 10mm; }
          body * { visibility: hidden !important; }
          .report-sheet, .report-sheet * { visibility: visible !important; }
          .report-sheet { position: absolute; left: 0; top: 0; width: 100%; border: none !important; box-shadow: none !important; padding: 0 !important; background: #fff !important; }
        }
        .report-frame { width: 100%; border-collapse: collapse; }
        .report-frame > thead > tr > td, .report-frame > tbody > tr > td { padding: 0; border: none; vertical-align: top; text-align: left; }
        .report-table { width: 100%; border-collapse: collapse; font-size: 12px; color: #111; }
        .report-table th, .report-table td { border: 1px solid #333; padding: 6px 8px; text-align: center; vertical-align: middle; }
        .report-table thead th { background: #2d2d2d; color: #fff; font-size: 11px; letter-spacing: .3px; font-weight: 700; }
        .report-table td.left { text-align: left; }
        .report-table td.money { font-weight: 600; }
        .report-table td.empty { padding: 24px; color: #9ca3af; }
        .report-table td.projno { font-weight: 700; font-size: 15px; background: #f1f5f9; }
        .report-table td.supplier { font-weight: 700; font-size: 14px; background: #f1f5f9; text-align: left; }
        .report-table td.type { font-weight: 600; background: #fafafa; }
        .report-table td.paid { background: #16a34a; color: #fff; font-weight: 700; }
        .report-table td.unpaid { background: #dc2626; color: #fff; font-weight: 700; }
        .report-table tr.total td { background: #1f2937; color: #fff; font-weight: 800; font-size: 13px; }
        .report-table tr.total td.left { text-align: left; letter-spacing: .5px; }
      `}</style>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-[5px] leading-[1.35]">
          <PageCrumbs items={[{ label: 'Operations', href: '/production' }, { label: 'Reports', href: '/production/reports' }]} />
          <h1 className="m-0 text-[28px] font-semibold leading-[1.35] text-[var(--color-secondary-700)] dark:text-ui-heading">Reports</h1>
          <p className="m-0 text-[13px] text-ui-body">Pick one or more reports, filter, then print on A4. Rows without a PF code are included.</p>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" size="toolbar" onClick={() => void load()} disabled={loading} aria-label="Reload the board's rows">
            <RefreshCw size={14} aria-hidden className={loading ? 'animate-spin' : undefined} /> Refresh
          </Button>
          <span className="text-[13px] text-ui-text-secondary">{totalRows} row{totalRows === 1 ? '' : 's'}</span>
          <Button variant="primary" size="toolbar" onClick={() => window.print()} disabled={totalRows === 0}>
            <Printer size={15} aria-hidden /> Print
          </Button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col gap-3 rounded-[8px] border border-ui-divider bg-ui-surface p-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Reports">
          {REPORT_TEMPLATES.map(t => {
            const on = templates.includes(t.key);
            return (
              <button key={t.key} type="button" aria-pressed={on} onClick={() => toggleTemplate(t.key)}
                className="h-9 cursor-pointer rounded-[6px] px-4 text-[13px]"
                style={on ? { background: t.color, color: '#fff', border: `1px solid ${t.color}`, fontWeight: 700 } : { background: 'var(--ui-input-bg)', color: 'var(--ui-body, inherit)', border: '1px solid var(--ui-input-border)', fontWeight: 500 }}>
                {t.label}
              </button>
            );
          })}
          <Button variant={templates.length === REPORT_TEMPLATES.length ? 'primary' : 'outline'} size="toolbar"
            onClick={() => setTemplates(REPORT_TEMPLATES.map(t => t.key))}>All (Combined)</Button>
        </div>

        {singleTmpl?.statusOptions && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Status">
            <span className="text-[12px] font-medium text-ui-text-secondary">Status</span>
            <button type="button" aria-pressed={statuses.length === 0} onClick={() => setStatuses([])}
              className={cn('h-7 cursor-pointer rounded-[4px] border px-2.5 text-[12px]', statuses.length === 0 ? 'border-[var(--color-secondary-700)] bg-[var(--color-secondary-700)] font-semibold text-white' : 'border-ui-input-border bg-ui-input-bg text-ui-body')}>
              All ({singleTmpl.statusOptions.reduce((a, s) => a + (counts[s] ?? 0), 0)})
            </button>
            {singleTmpl.statusOptions.map(s => {
              const st = statusStyle(s); const on = statuses.includes(s);
              return (
                <button key={s} type="button" aria-pressed={on}
                  onClick={() => setStatuses(prev => { const next = on ? prev.filter(x => x !== s) : [...prev, s]; return next.length === singleTmpl.statusOptions!.length ? [] : next; })}
                  className={cn('h-7 cursor-pointer rounded-[4px] px-2.5 text-[12px] font-semibold', on ? 'ring-2 ring-[var(--color-secondary-700)] ring-offset-1' : 'opacity-80')}
                  style={{ background: st.bg, color: st.fg, border: 'none' }}>
                  {st.label} ({counts[s] ?? 0})
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Toggle label="Group by" value={[groupMode]} onPick={setGroupMode}
            options={[{ value: 'project', label: 'Project' }, { value: 'supplier', label: 'Supplier' }, { value: 'group', label: 'Group' }]} />
          {groupMode === 'project' && suppliers.size !== 1 && (
            <Toggle label="Layout" value={[layout]} onPick={setLayout}
              options={[{ value: 'bySupplier', label: 'Supplier by supplier' }, { value: 'mixed', label: 'Mixed (by project)' }]} />
          )}
          <Toggle label="Source" multi value={sources} onPick={toggleSource} options={SOURCES} />
          {groupMode === 'supplier' && can.payment && (
            <Toggle label="Payment" value={[payment || 'all'] as string[]} onPick={v => setPayment(v === 'all' ? '' : v as 'paid' | 'unpaid')}
              options={[{ value: 'all', label: 'All' }, { value: 'paid', label: 'Paid' }, { value: 'unpaid', label: 'Unpaid' }]} />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <MultiFilter label="Type" options={avail.types.map(t => ({ value: t, label: t }))} selected={types}
            onChange={next => setTypes(next.size === avail.types.length ? new Set() : next)} />
          <MultiFilter label="Half" options={avail.halves.map(h => ({ value: h, label: halfLabel(h) }))} selected={halves} onChange={setHalves} />
          <MultiFilter label="Supplier" options={avail.suppliers.map(s => ({ value: s, label: s }))} selected={suppliers} onChange={setSuppliers} searchPlaceholder="Search supplier..." />
          <span className="mx-2 h-6 w-px bg-ui-divider" aria-hidden />
          {can.money && <Check label="Show PF Price" checked={showPrice} onChange={setShowPrice} />}
          {can.money && <Check label="Show Invoice Price" checked={showInvoice} onChange={setShowInvoice} />}
          <Check label="Show Ordered Date" checked={showDate} onChange={setShowDate} />
          {groupMode === 'supplier' && can.payment && <Check label="Show Payment" checked={showPayment} onChange={setShowPayment} />}
          <span className="ml-auto" />
          <Toggle label="Paper" value={[orientation]} onPick={setOrientation}
            options={[{ value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }]} />
        </div>
      </div>

      {error ? (
        <ErrorState title="Reports could not load" description={error} actions={<Button variant="outline" size="sm" onClick={() => void load()}>Try again</Button>} />
      ) : entries === null ? (
        <LoadingState title="Loading the board's rows…" />
      ) : (
        <div className="report-sheet overflow-x-auto rounded-[8px] border border-ui-divider bg-white p-6 text-[#111]">
          {/* The header sits in <thead>, which the browser repeats at the top of every printed page. */}
          <table className="report-frame">
            <thead><tr><td>
              <div className="flex items-center justify-between gap-4 border-b-2 border-[#111] pb-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/trust-lines-report-logo.png" alt="Trust Lines" style={{ height: 110, width: 'auto', maxWidth: 300, objectFit: 'contain' }} />
                <div className="flex-1 text-center text-[13px] font-bold tracking-[1px] text-[#374151]">{headerTypes}</div>
                <div className="text-right text-[13px] font-bold">DATE: {todayDmy()}</div>
              </div>
            </td></tr></thead>
            <tbody><tr><td>
              {totalRows === 0 && <p className="m-0 py-10 text-center text-[13px] text-[#6b7280]">No rows match these filters.</p>}
              {useBlocks
                ? blocks.map((b, bi) => (
                  // Each supplier starts a new page; its reports flow on together.
                  <div key={b.supplier} style={bi > 0 ? PAGE_BREAK : undefined}>
                    {b.reports.map((r, i) => section(r, `${b.supplier}-${r.template.key}`, i > 0 ? SAME_PAGE : undefined, b.supplier))}
                  </div>
                ))
                : (single ? reports : reports.filter(r => r.shownRowCount > 0)).map((r, i) =>
                  section(r, r.template.key, i > 0 ? (oneSupplier ? SAME_PAGE : PAGE_BREAK) : undefined, oneSupplier))}

              {grand && totalRows > 0 && (priceOn || invoiceOn || paymentOn) && (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-6 rounded-[8px] px-5 py-4 text-white" style={{ background: 'linear-gradient(90deg,#0f172a,#1f2937)', breakBefore: 'avoid' }}>
                  <span className="text-[18px] font-black tracking-[.5px]">GRAND TOTAL — ALL</span>
                  <div className="flex flex-wrap gap-8">
                    {([
                      priceOn && ['PF PRICE', grand.priceUsd, grand.priceTl],
                      invoiceOn && ['INVOICE PRICE', grand.invoiceUsd, grand.invoiceTl],
                      paymentOn && ['PAID', grand.paidUsd, grand.paidTl],
                      paymentOn && ['DUE', grand.remUsd, grand.remTl],
                    ].filter(Boolean) as [string, number, number][]).map(([label, usd, tl]) => (
                      <Fragment key={label}>
                        <div className="flex min-w-[170px] flex-col items-end">
                          <span className="text-[11px] tracking-[.5px] opacity-70">{label}</span>
                          <span className="text-[15px] font-extrabold">{moneyText('$', usd)}</span>
                          <span className="text-[15px] font-extrabold">{moneyText('₺', tl)}</span>
                        </div>
                      </Fragment>
                    ))}
                  </div>
                </div>
              )}
            </td></tr></tbody>
          </table>
        </div>
      )}
    </div>
  );
}
