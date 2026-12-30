'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, CircleCheck, Clock, Download, Factory, Search, Wallet,
  Hourglass, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal, ModalContent } from '@/components/ui/modal';
import { PageCrumbs } from '@/components/platform/shared/PageCrumbs';
import { HEADING } from '@/components/platform/shared/panelStyles';
import { toneBg, toneFg } from '@/components/platform/production/operational-board/boardStyles';
import { useTrustLive } from '@/components/platform/production/useTrustLive';
import { cn } from '@/lib/utils';
import {
  ISSUE_LABEL, SOURCES, SOURCE_LABEL, isEmptyVendor, type Money, type SupplierTotals, type TotalIssue, type VendorTotal,
} from '@/lib/suppliers/supplierTotal';

// Operations → Supplier Total (lib/suppliers/supplierTotal.ts). Read only. One table instead of the
// Trust System's four side-by-side blocks: a row per supplier that opens into Projects / Direct
// Order / Missing & Extra / Trust Stock, the column groups Production · Paid · Due now · Due later
// in USD and TL, and the grand total pinned at the bottom. Updates live with the Trust System.

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtUsd = (n: number) => (Math.abs(n) < 0.005 ? '—' : usd.format(n));
export const fmtTl = (n: number) => (Math.abs(n) < 0.005 ? '—' : `${n < 0 ? '-' : ''}₺${num2.format(Math.abs(n))}`);

const GROUPS: { key: 'production' | 'paid' | 'remaining' | 'future'; label: string; hint: string; tone: string }[] = [
  { key: 'production', label: 'Production', hint: 'Invoice when entered, else PF', tone: 'info' },
  { key: 'paid', label: 'Paid', hint: 'Paid 1 + Paid 2', tone: 'success' },
  { key: 'remaining', label: 'Due now', hint: 'REMAINING: to pay now (signed and ready, or the advance while waiting for payment)', tone: 'warning' },
  { key: 'future', label: 'Due later', hint: 'FUTURE: to pay later (not signed or not ready yet)', tone: 't0' },
];
const cellsOf = (m: Money) => [m.productionUsd, m.productionTl, m.paidUsd, m.paidTl, m.remainingUsd, m.remainingTl, m.futureUsd, m.futureTl];

const NAME_W = 300;
const NUM_W = 132;
const TH = 'sticky z-20 whitespace-nowrap border-b border-ui-divider bg-ui-surface px-3 text-[12px] font-semibold text-ui-heading';
const CELL = 'whitespace-nowrap border-b border-ui-divider px-3 py-2.5 text-right text-[13px] tabular-nums';

export function SupplierTotalClient() {
  const [data, setData] = useState<SupplierTotals | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [dueOnly, setDueOnly] = useState(false);
  const [showEmpty, setShowEmpty] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [checkOpen, setCheckOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/supplier-totals', { cache: 'no-store' }).catch(() => null);
    const body = await res?.json().catch(() => null) as (SupplierTotals & { error?: string }) | null;
    if (!res?.ok || !body || body.error) { setError(body?.error || 'Could not load the supplier totals.'); return; }
    setError('');
    setData(body);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useTrustLive(() => { void load(); });

  const shown = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.vendors.filter(v =>
      (showEmpty || !isEmptyVendor(v)) &&
      (!dueOnly || Math.abs(v.total.remainingUsd) >= 0.005 || Math.abs(v.total.remainingTl) >= 0.005) &&
      (!q || `${v.code ?? ''} ${v.name}`.toLowerCase().includes(q)));
  }, [data, query, dueOnly, showEmpty]);

  const hiddenEmpty = data ? data.vendors.filter(isEmptyVendor).length : 0;
  const allOpen = shown.length > 0 && shown.every(v => open.has(v.id));
  const toggle = (id: string) => setOpen(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const exportExcel = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const { downloadSupplierTotalExcel } = await import('@/lib/excel/supplierTotalExcel');
      await downloadSupplierTotalExcel(data, showEmpty);
    } finally {
      setExporting(false);
    }
  };

  const issues = data?.issues ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-[5px] leading-[1.35]">
          <PageCrumbs items={[{ label: 'Operations', href: '/production' }, { label: 'Suppliers', href: '/suppliers' }, { label: 'Supplier Total', href: '/supplier-total' }]} />
          <h1 className={cn('m-0 text-[28px] font-semibold leading-[1.35]', HEADING)}>Supplier Total</h1>
          <p className="m-0 text-[13px] text-ui-body">
            {data ? `${shown.length} supplier${shown.length === 1 ? '' : 's'} · Projects, Direct Order, Missing & Extra and Trust Stock · updates live` : 'Loading supplier totals…'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {data && (issues.length > 0 ? (
            <button
              type="button" onClick={() => setCheckOpen(true)}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border-0 px-3 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ui-focus-ring"
              style={{ background: toneBg('danger'), color: toneFg('danger') }}
            >
              <AlertTriangle size={16} aria-hidden /> {issues.length} item{issues.length === 1 ? '' : 's'} to fix
            </button>
          ) : (
            <span className="inline-flex h-9 items-center gap-2 rounded-[6px] px-3 text-[13px] font-medium" style={{ background: toneBg('success'), color: toneFg('success') }}>
              <CircleCheck size={16} aria-hidden /> All payments fit their prices
            </span>
          ))}
          <Button variant="primary" onClick={exportExcel} disabled={!data || exporting}>
            <Download aria-hidden /> {exporting ? 'Exporting…' : 'Export Excel'}
          </Button>
        </div>
      </div>

      {error && !data && <EmptyState boxed icon={<AlertTriangle />} title="Could not load" description={error} />}

      {data && (
        <>
          {/* ── Totals ── */}
          <dl className="m-0 grid grid-cols-1 overflow-hidden rounded-[8px] border border-ui-divider bg-ui-surface sm:grid-cols-2 xl:grid-cols-4">
            <Stat icon={Factory} label="Production" usdV={data.grand.productionUsd} tlV={data.grand.productionTl} tone="info" />
            <Stat icon={Wallet} label="Paid" usdV={data.grand.paidUsd} tlV={data.grand.paidTl} tone="success" />
            <Stat icon={Clock} label="Due now" usdV={data.grand.remainingUsd} tlV={data.grand.remainingTl} tone="warning" strong />
            <Stat icon={Hourglass} label="Due later" usdV={data.grand.futureUsd} tlV={data.grand.futureTl} tone="t0" />
          </dl>

          {/* ── Toolbar ── */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative w-[300px] max-w-full">
                <Search size={16} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ui-text-secondary" />
                <input
                  type="search" aria-label="Search suppliers" placeholder="Search supplier code or name…" value={query} onChange={e => setQuery(e.target.value)}
                  className="h-9 w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg pl-[34px] pr-2.5 text-[13px] text-ui-heading outline-none placeholder:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ui-focus-ring"
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                <Checkbox checked={dueOnly} onCheckedChange={v => setDueOnly(!!v)} /> Only with something due now
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                <Checkbox checked={showEmpty} onCheckedChange={v => setShowEmpty(!!v)} /> Show suppliers with no items{hiddenEmpty > 0 && !showEmpty ? ` (${hiddenEmpty})` : ''}
              </label>
            </div>
            <Button variant="outline" size="sm" disabled={shown.length === 0}
              onClick={() => setOpen(allOpen ? new Set() : new Set(shown.map(v => v.id)))}>
              {allOpen ? <ChevronsDownUp aria-hidden /> : <ChevronsUpDown aria-hidden />} {allOpen ? 'Collapse all' : 'Expand all'}
            </Button>
          </div>

          {/* ── Table ── */}
          {shown.length === 0 ? (
            <EmptyState boxed icon={<Search />} title="No suppliers here" description="No supplier matches this search or filter." />
          ) : (
            <div className="max-h-[calc(100dvh-330px)] min-h-[320px] overflow-auto rounded-[8px] border border-ui-divider">
              <table className="w-full min-w-max table-fixed border-separate border-spacing-0">
                <colgroup>
                  <col style={{ width: NAME_W }} />
                  {GROUPS.flatMap(g => [<col key={`${g.key}u`} style={{ width: NUM_W }} />, <col key={`${g.key}t`} style={{ width: NUM_W }} />])}
                </colgroup>
                <thead>
                  <tr>
                    <th rowSpan={2} scope="col" className={cn(TH, 'left-0 top-0 z-30 h-[68px] border-r text-left')}>Supplier</th>
                    {GROUPS.map(g => (
                      <th key={g.key} colSpan={2} scope="colgroup" title={g.hint}
                        className={cn(TH, 'top-0 h-[36px] border-l border-ui-divider text-center')}
                        style={{ boxShadow: `inset 0 3px 0 ${toneFg(g.tone)}` }}>
                        {g.label}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {GROUPS.flatMap(g => [
                      <th key={`${g.key}u`} scope="col" className={cn(TH, 'top-[36px] h-[32px] border-l text-right text-[11px] font-medium text-ui-text-secondary')}>USD</th>,
                      <th key={`${g.key}t`} scope="col" className={cn(TH, 'top-[36px] h-[32px] text-right text-[11px] font-medium text-ui-text-secondary')}>TL</th>,
                    ])}
                  </tr>
                </thead>
                <tbody>
                  {shown.map(v => (
                    <VendorRows key={v.id} vendor={v} open={open.has(v.id)} onToggle={() => toggle(v.id)} />
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" className="sticky bottom-0 left-0 z-30 border-r border-ui-divider bg-[var(--color-secondary-700)] px-3 py-3 text-left text-[13px] font-semibold text-white dark:bg-primary-50 dark:text-primary-950">
                      Grand total
                    </th>
                    {cellsOf(data.grand).map((n, i) => (
                      <td key={i} className={cn(CELL, 'sticky bottom-0 z-20 border-b-0 bg-[var(--color-secondary-700)] font-semibold text-white dark:bg-primary-50 dark:text-primary-950', i % 2 === 0 && 'border-l border-white/20 dark:border-black/10')}>
                        {i % 2 === 0 ? fmtUsd(n) : fmtTl(n)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}

      <CheckModal open={checkOpen} onOpenChange={setCheckOpen} issues={issues} vendors={data?.vendors ?? []} />
    </div>
  );
}

function Stat({ icon: Icon, label, usdV, tlV, tone, strong }: { icon: LucideIcon; label: string; usdV: number; tlV: number; tone: string; strong?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3 border-b border-r border-ui-divider px-4 py-3.5 xl:border-b-0 xl:last:border-r-0">
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[8px]" style={{ background: toneBg(tone), color: toneFg(tone) }}>
        <Icon size={20} strokeWidth={1.7} />
      </span>
      <div className="flex min-w-0 flex-col">
        <dt className="text-[12px] text-ui-text-secondary">{label}</dt>
        <dd className="m-0 flex flex-col">
          <span className={cn('text-[22px] leading-tight tabular-nums', strong ? 'font-bold' : 'font-semibold', HEADING, usdV < -0.005 && 'text-[var(--status-danger-fg)] dark:text-[var(--status-danger-fg)]')}>{fmtUsd(usdV)}</span>
          <span className={cn('text-[13px] tabular-nums text-ui-body', tlV < -0.005 && 'text-[var(--status-danger-fg)]')}>{fmtTl(tlV)}</span>
        </dd>
      </div>
    </div>
  );
}

function Num({ n, tl, first, strong }: { n: number; tl: boolean; first: boolean; strong?: boolean }) {
  const neg = n < -0.005;
  return (
    <td
      className={cn(CELL, 'bg-inherit', first && 'border-l', strong && 'font-semibold', Math.abs(n) < 0.005 ? 'text-ui-text-secondary' : 'text-ui-heading')}
      style={neg ? { color: toneFg('danger') } : undefined}
      title={neg ? 'Negative: more was paid than this part of the price' : undefined}
    >
      {tl ? fmtTl(n) : fmtUsd(n)}
    </td>
  );
}

function VendorRows({ vendor: v, open, onToggle }: { vendor: VendorTotal; open: boolean; onToggle: () => void }) {
  const Chevron = open ? ChevronDown : ChevronRight;
  const sources = SOURCES.filter(s => v.rows[s]);
  return (
    <Fragment>
      <tr className="group bg-ui-page-bg hover:bg-ui-hover-bg">
        <th scope="row" className="sticky left-0 z-10 border-b border-r border-ui-divider bg-inherit p-0 text-left font-normal">
          <button
            type="button" onClick={onToggle} aria-expanded={open} disabled={sources.length === 0}
            className="flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-2 py-2 text-left disabled:cursor-default"
          >
            <Chevron size={18} aria-hidden className={cn('shrink-0 text-ui-text-secondary', sources.length === 0 && 'invisible')} />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className={cn('truncate text-[13px] font-semibold', HEADING)}>
                {v.code ? <span className="tabular-nums">{v.code}</span> : null}{v.code ? ' · ' : ''}{v.name || 'Unnamed supplier'}
              </span>
              <span className="text-[11px] text-ui-text-secondary">
                {v.itemCount} item{v.itemCount === 1 ? '' : 's'}{!v.active ? ' · inactive' : ''}
              </span>
            </span>
          </button>
        </th>
        {cellsOf(v.total).map((n, i) => <Num key={i} n={n} tl={i % 2 === 1} first={i % 2 === 0} strong />)}
      </tr>
      {open && sources.map(s => (
        <tr key={s} className="bg-ui-surface">
          <th scope="row" className="sticky left-0 z-10 border-b border-r border-ui-divider bg-inherit py-2 pl-[38px] pr-3 text-left text-[12px] font-medium text-ui-body">
            {SOURCE_LABEL[s]}
          </th>
          {cellsOf(v.rows[s]!).map((n, i) => <Num key={i} n={n} tl={i % 2 === 1} first={i % 2 === 0} />)}
        </tr>
      ))}
    </Fragment>
  );
}

function CheckModal({ open, onOpenChange, issues, vendors }: { open: boolean; onOpenChange: (o: boolean) => void; issues: TotalIssue[]; vendors: VendorTotal[] }) {
  const name = useMemo(() => new Map(vendors.map(v => [v.id, v.code ? `${v.code} - ${v.name}` : v.name])), [vendors]);
  const money = (n: number, c: TotalIssue['currency']) => (c === 'TL' ? fmtTl(n) : fmtUsd(n));
  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="xl" title="Check: payments vs prices"
        description={`${issues.length} item${issues.length === 1 ? '' : 's'} where the payment does not fit the price. Fix them on the Production Board or in Trust Stock.`}>
        <div className="max-h-[60dvh] overflow-auto rounded-[8px] border border-ui-divider">
          <table className="w-full border-separate border-spacing-0 text-[12px]">
            <thead>
              <tr>
                {['Problem', 'Page', 'Project', 'PF Code', 'Supplier', 'Price', 'Paid', 'Difference'].map((h, i) => (
                  <th key={h} className={cn('sticky top-0 z-10 whitespace-nowrap border-b border-ui-divider bg-ui-surface px-3 py-2 font-semibold text-ui-heading', i >= 5 ? 'text-right' : 'text-left')}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {issues.map((x, i) => (
                <tr key={`${x.itemId}-${x.kind}-${x.currency}-${i}`}>
                  <td className="border-b border-ui-divider px-3 py-2">
                    <span className="inline-flex items-center rounded-[4px] px-1.5 py-0.5 font-medium"
                      style={{ background: toneBg(x.kind === 'RULE_UNREADABLE' ? 'warning' : 'danger'), color: toneFg(x.kind === 'RULE_UNREADABLE' ? 'warning' : 'danger') }}>
                      {ISSUE_LABEL[x.kind](x.currency)}
                    </span>
                    {x.rule ? <span className="ml-1.5 text-ui-text-secondary">“{x.rule}”</span> : null}
                  </td>
                  <td className="whitespace-nowrap border-b border-ui-divider px-3 py-2">{SOURCE_LABEL[x.source]}</td>
                  <td className="whitespace-nowrap border-b border-ui-divider px-3 py-2">
                    {x.projectId ? <Link href={`/projects/${x.projectId}`} className="font-medium text-ui-heading underline-offset-2 hover:underline">{x.ref}</Link> : (x.ref ?? '—')}
                  </td>
                  <td className="whitespace-nowrap border-b border-ui-divider px-3 py-2">{x.pfCode || '—'}</td>
                  <td className="max-w-[220px] truncate border-b border-ui-divider px-3 py-2">{name.get(x.vendorId) ?? '—'}</td>
                  <td className="whitespace-nowrap border-b border-ui-divider px-3 py-2 text-right tabular-nums">{x.kind === 'RULE_UNREADABLE' ? '' : money(x.price, x.currency)}</td>
                  <td className="whitespace-nowrap border-b border-ui-divider px-3 py-2 text-right tabular-nums">{x.kind === 'RULE_UNREADABLE' ? '' : money(x.paid, x.currency)}</td>
                  <td className="whitespace-nowrap border-b border-ui-divider px-3 py-2 text-right font-semibold tabular-nums" style={{ color: toneFg('danger') }}>
                    {x.kind === 'RULE_UNREADABLE' ? '' : money(x.paid - x.price, x.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ModalContent>
    </Modal>
  );
}
