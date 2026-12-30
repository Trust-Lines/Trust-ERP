'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Boxes, DownloadCloud, Loader2, Plus, Rows3, Search, Upload } from 'lucide-react';
import { PageCrumbs } from '@/components/platform/shared/PageCrumbs';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/lib/utils';
import { importFromTrust, reloadTrustStock, stockTile, useTrustStocks, type StockCan } from './store';
import { ErrorState } from '@/components/ui/feedback-states';
import { Button } from '@/components/ui/button';
import { NewStockDialog } from './TrustStockForms';
import { StockOverview } from './StockOverview';
import { OperationalBoard } from '@/components/platform/production/OperationalBoard';
import { BoardConfigContext, type BoardConfig } from '@/components/platform/production/operational-board/boardConfig';
import { NO_ACCESS } from '@/components/platform/production/operational-board/boardStyles';
import type { ColumnKey, PItem, PSection } from '@/lib/production/boardModel';
import type { ProductionAccess } from '@/lib/production/access';
import { PfPdfImportDialog, type ImportedResult } from './PfPdfImportDialog';
import { HEADING } from '@/components/platform/shared/panelStyles';

// Trust Stock (GM 2026-12-30: "the Production Board's table, same design"): the stock lines are the
// Production Board's own table (OperationalBoard) pointed at /api/trust-stock — each stock batch is a
// "project" row group, the lines its rows; the Accounting button adds the board's Accounting card.
// Cells edit in place and save at once (migration 195); "Import from Trust System" brings in what
// changed there (lib/trust/stockSync.ts).
// Internal only — PF and vendor prices must never reach tlines_pm (the page enforces it).

const TRUST_STOCK_BOARD: BoardConfig = {
  itemUrl: id => `/api/trust-stock/items/${id}`,
  itemsUrl: '/api/trust-stock/items',
  paymentUrl: id => `/api/trust-stock/items/${id}`,
  payGroups: ['acc'],
  title: 'Trust Stock',
  grandLabel: 'Trust Stock\u2019s Total',
  labels: { projectNo: 'Stock' },
  widthsKey: 'trust-stock-widths',
  emptyTitle: 'No stock lines yet',
  emptyText: 'Import from the Trust System or create a stock batch.',
};

const COLUMNS: ColumnKey[] = ['projectNo', 'type', 'pfCode', 'vendor', 'orderNo', 'pfSignStatus', 'status', 'std', 'etd', 'rtr', 'rtd', 'pfUsd', 'pfTl', 'invoice', 'invoiceTl', 'paymentRule'];
// Roles page → Trust Stock: prices / edit / delete (GM 2026-12-30). The server enforces the same.
const accessFor = (can: StockCan): ProductionAccess => ({ ...NO_ACCESS, viewPf: true, viewMoney: can.prices, editStatus: can.edit, editRows: can.edit, deleteRows: can.delete });

/**
 * A PF saved through "Upload PF PDF" is in the Trust System now: import it from there, so the page
 * and the Trust System share the same line (and nothing is added twice).
 */
async function onImported({ stockCode, data }: ImportedResult) {
  if (await importFromTrust()) toast.success(`${data.pfCode} added to ${stockCode}`, { description: `${data.products.length} product${data.products.length === 1 ? '' : 's'}, pending verification until received.` });
}

export function TrustStockClient({ canUploadPf = false }: { canUploadPf?: boolean }) {
  const { stocks, sections, can, loaded, error, addStock } = useTrustStocks();
  const access = useMemo(() => accessFor(can), [can]);
  const [importing, setImporting] = useState(false);
  const runImport = async () => { setImporting(true); await importFromTrust(); setImporting(false); };
  const [pdfOpen, setPdfOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [newStock, setNewStock] = useState(false);
  const [overview, setOverview] = useState(false);
  // The board's Accounting card (paid / remaining / not ordered) beside the lines.
  const [accounting, setAccounting] = useState(false);

  const visible = useMemo<PSection[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sections;
    const hay = (no: string | number | null | undefined) => { const code = String(no ?? ''); return `stock ${stockTile(code).rest} ${code}`.toLowerCase(); };
    const vendor = (v: PItem['vendor']) => (typeof v === 'string' ? v : `${v?.code ?? ''} ${v?.name ?? ''}`);
    return sections.map(sec => ({
      ...sec,
      projects: sec.projects
        .map(p => hay(p.projectNo).includes(q) ? p : {
          ...p,
          items: (p.items ?? []).filter(i => `${i.type} ${i.pfCode ?? ''} ${vendor(i.vendor)} ${i.orderNo ?? ''}`.toLowerCase().includes(q)),
        })
        .filter(p => (p.items ?? []).length > 0 || hay(p.projectNo).includes(q)),
    })).filter(sec => sec.projects.length > 0);
  }, [sections, query]);

  const lines = stocks.reduce((n, s) => n + s.items.length, 0);

  return (
    <div className="flex flex-col gap-[30px]">
      <div className="flex flex-col gap-[5px] leading-[1.35]">
        <PageCrumbs items={[{ label: 'Operations', href: '/production' }, { label: 'Trust Stock', href: '/trust-stock' }]} />
        <h1 className={cn('m-0 text-[28px] font-semibold leading-[1.35]', HEADING)}>Trust Stock</h1>
        <p className="m-0 text-[13px] text-ui-body">
          {stocks.length} stock{stocks.length === 1 ? '' : 's'} · {lines} line{lines === 1 ? '' : 's'}
        </p>
      </div>

      {/* ── Toolbar ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {can.prices && <div role="group" aria-label="Accounting" className="inline-flex h-9 gap-0.5 rounded-[6px] border border-ui-divider bg-ui-surface p-0.5">
            <button
              type="button" aria-pressed={accounting} onClick={() => setAccounting(v => !v)}
              className={cn('cursor-pointer rounded-[4px] border-0 px-4 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ui-focus-ring',
                accounting ? 'bg-[var(--color-secondary-700)] text-white dark:bg-primary-50 dark:text-primary-950' : 'bg-transparent text-ui-body hover:bg-ui-hover-bg')}
            >
              Accounting
            </button>
          </div>}
          <div className="relative w-[285px] max-w-full">
            <Search size={16} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ui-text-secondary" />
            <input
              type="search" aria-label="Search stock" placeholder="Search stock, PF, vendor…"
              value={query} onChange={e => setQuery(e.target.value)}
              className="h-9 w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg pl-[34px] pr-2.5 text-[13px] leading-[1.45] text-ui-heading outline-none placeholder:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-ui-focus-ring"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Figma toolbar (node 598:22871): Upload PF PDF (outline), Stock Contents (primary), New Stock (accent).
              Upload reads the PF in the Trust System (PfPdfImportDialog); hidden for roles that can't write there. */}
          {can.edit && <button
            type="button" onClick={() => void runImport()} disabled={importing}
            title="Bring in stock, PF lines, products and what was taken from the Trust System. Changes made here are kept."
            className={cn('inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border border-[var(--color-secondary-700)] bg-transparent pl-4 pr-5 text-[13px] font-medium leading-[1.35] transition-colors hover:bg-ui-hover-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-focus-ring disabled:cursor-wait disabled:opacity-60 dark:border-ui-heading', HEADING)}
          >
            {importing ? <Loader2 size={16} aria-hidden className="animate-spin" /> : <DownloadCloud size={16} aria-hidden />} Import from Trust System
          </button>}
          {canUploadPf && can.edit && (
            <button
              type="button" onClick={() => setPdfOpen(true)}
              className={cn('inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border border-[var(--color-secondary-700)] bg-transparent pl-4 pr-5 text-[13px] font-medium leading-[1.35] transition-colors hover:bg-ui-hover-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-focus-ring dark:border-ui-heading', HEADING)}
            >
              <Upload size={16} aria-hidden /> Upload PF PDF
            </button>
          )}
          <button
            type="button" onClick={() => setOverview(true)}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-[var(--color-secondary-700)] pl-4 pr-5 text-[13px] font-medium leading-[1.35] text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-focus-ring dark:bg-primary-50 dark:text-primary-950"
          >
            <Rows3 size={16} aria-hidden /> Stock Contents
          </button>
          {can.edit && <button
            type="button" onClick={() => setNewStock(true)}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-ui-btn-accent pl-6 pr-8 text-[13px] font-medium leading-[1.35] text-ui-btn-accent-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-focus-ring"
          >
            <Plus size={16} aria-hidden /> New Stock
          </button>}
        </div>
      </div>

      {!loaded ? (
        <div role="status" className="flex items-center justify-center gap-2 py-16 text-[13px] text-ui-text-secondary">
          <Loader2 size={16} aria-hidden className="animate-spin" /> Loading Trust Stock…
        </div>
      ) : error ? (
        <ErrorState title="Trust Stock could not load" description={error} actions={<Button variant="outline" size="sm" onClick={() => window.location.reload()}>Try again</Button>} />
      ) : stocks.length === 0 ? (
        <EmptyState
          boxed icon={<Boxes />} title="No stock yet"
          description="Import from the Trust System, upload a PF PDF, or create a stock batch."
          action={<button type="button" onClick={() => setNewStock(true)} className="inline-flex h-9 items-center gap-2 rounded-[6px] border-0 bg-ui-btn-accent px-5 text-[13px] font-medium text-ui-btn-accent-fg hover:opacity-90"><Plus size={16} aria-hidden /> New Stock</button>}
        />
      ) : visible.length === 0 ? (
        <EmptyState boxed icon={<Search />} title="No matching stock" description="Try another PF code, vendor, order or stock code." />
      ) : (
        <BoardConfigContext.Provider value={TRUST_STOCK_BOARD}>
          <OperationalBoard sections={visible} columns={COLUMNS} access={access} payments={accounting && can.prices} payEdit={can.edit && can.prices}
            onSaved={() => void reloadTrustStock()} projectMenu={false} />
        </BoardConfigContext.Provider>
      )}

      <StockOverview open={overview} onOpenChange={setOverview} stocks={stocks} canEdit={can.edit} canDelete={can.delete} />
      {canUploadPf && <PfPdfImportDialog open={pdfOpen} onOpenChange={setPdfOpen} onImported={onImported} />}
      <NewStockDialog open={newStock} onOpenChange={setNewStock} existing={stocks.map(s => s.code)} onCreate={code => { void addStock(code); }} />
    </div>
  );
}
