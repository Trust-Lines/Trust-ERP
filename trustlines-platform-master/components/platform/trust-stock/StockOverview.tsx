'use client';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import {
  ArrowDownUp, BookmarkCheck, CheckCircle2, ChevronDown, ChevronRight, CircleAlert, CircleDashed, Drill, Eye, FileText, Hourglass,
  ListOrdered, LogIn, Package, PackageOpen, Plus, RefreshCw, Search, X, type LucideIcon,
} from 'lucide-react';
import { FileViewer } from '@/components/platform/projects/FileViewer';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ToneChip } from '@/components/ui/tone-chip';
import { cn } from '@/lib/utils';
import type { PartStatus, StockPart, TrustStock, TrustStockItem } from './types';
import {
  available, dimsFromText, fmtDay, newId, onHand, partStatus, remainingPct, reorderPcs, toOrder, used, useStockParts,
} from './store';
import { HEADING } from '@/components/platform/shared/panelStyles';
import { TD, toneBg, toneFg } from '@/components/platform/production/operational-board/boardStyles';

// Stock Overview (GM 2026-12-30: "design system, like the board"): every product received under
// the Trust Stock lines. One summary strip, the status filters with their counts (they replace the
// coloured KPI blocks and the tabs), and the Production Board's table look — one folding band per
// stock order (stock, PF, vendor, date, Add item, View PDF), spreadsheet cells, numbers on the
// right. Received, target and reorder % are edited in place and saved at once (/api/trust-stock);
// taken / returned / reserved and "Used in" come from the stock movements. Colours are status
// tokens only (meaning kept from the Trust System: healthy green, watch amber, reorder / out red).

const STATUS: Record<PartStatus, { label: string; tone: string; icon: LucideIcon }> = {
  healthy: { label: 'Healthy', tone: 'success', icon: CheckCircle2 },
  watch: { label: 'Watch', tone: 'warning', icon: Eye },
  reorder: { label: 'Reorder Now', tone: 't8', icon: RefreshCw },
  out: { label: 'Out of Stock', tone: 'danger', icon: CircleAlert },
  pending: { label: 'Pending Verification', tone: 't0', icon: Hourglass },
};

type Tab = 'all' | PartStatus | 'reorder_list';
const FILTERS: { key: Tab; label: string; tone?: string; icon?: LucideIcon }[] = [
  { key: 'all', label: 'All items' },
  ...(['healthy', 'watch', 'reorder', 'out', 'pending'] as const).map(k => ({ key: k as Tab, label: STATUS[k].label, tone: STATUS[k].tone, icon: STATUS[k].icon })),
  { key: 'reorder_list', label: 'Re-Order list', tone: 't7', icon: ListOrdered },
];

type ColKey = 'stock' | 'itemCode' | 'description' | 'dimensions' | 'ordered' | 'received' | 'target' | 'taken' | 'returned'
  | 'onHand' | 'reserved' | 'available' | 'remaining' | 'reorderAt' | 'order' | 'status' | 'usedIn';
const COLUMNS: { key: ColKey; label: string; w: number; num?: boolean }[] = [
  { key: 'stock', label: 'Stock', w: 120 },
  { key: 'itemCode', label: 'Item Code', w: 170 },
  { key: 'description', label: 'Description', w: 280 },
  { key: 'dimensions', label: 'D × W × H', w: 170 },
  { key: 'ordered', label: 'Ordered', w: 84, num: true },
  { key: 'received', label: 'Received', w: 96, num: true },
  { key: 'target', label: 'Target', w: 96, num: true },
  { key: 'taken', label: 'Taken', w: 76, num: true },
  { key: 'returned', label: 'Returned', w: 86, num: true },
  { key: 'onHand', label: 'On Hand', w: 86, num: true },
  { key: 'reserved', label: 'Reserved', w: 86, num: true },
  { key: 'available', label: 'Available', w: 90, num: true },
  { key: 'remaining', label: 'Remaining', w: 140 },
  { key: 'reorderAt', label: 'Reorder at', w: 150 },
  { key: 'order', label: 'To Order', w: 90, num: true },
  { key: 'status', label: 'Status', w: 190 },
  { key: 'usedIn', label: 'Used in', w: 120 },
];
// The stock is on every band already; its column is there for when a band is folded away.
const HIDDEN_AT_START: ColKey[] = ['stock'];

interface Line { stock: TrustStock; line: TrustStockItem; parts: StockPart[] }

export function StockOverview({ open, onOpenChange, stocks, canEdit = false, canDelete = false }: { open: boolean; onOpenChange: (open: boolean) => void; stocks: TrustStock[]; canEdit?: boolean; canDelete?: boolean }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/60 transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
        <DialogPrimitive.Popup className="fixed inset-2 z-50 flex flex-col gap-5 overflow-hidden rounded-[12px] border border-ui-divider bg-ui-page-bg p-5 font-ui text-ui-body shadow-04 outline-none transition-[scale,opacity] duration-150 data-starting-style:scale-[0.98] data-starting-style:opacity-0 data-ending-style:opacity-0 sm:inset-6 sm:p-7">
          {open && <Body stocks={stocks} canEdit={canEdit} canDelete={canDelete} />}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Body({ stocks, canEdit, canDelete }: { stocks: TrustStock[]; canEdit: boolean; canDelete: boolean }) {
  const { parts, savePart, patchPart, removePart } = useStockParts();
  // The PF PDF open in the view-only viewer (no download, GM 2026-12-30).
  const [pdf, setPdf] = useState<{ id: string; name: string } | null>(null);
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest'>('newest');
  const [tab, setTab] = useState<Tab>('all');
  const [hidden, setHidden] = useState<Set<ColKey>>(() => new Set(HIDDEN_AT_START));
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ lineId: string; part: StockPart | null } | null>(null);
  const cols = COLUMNS.filter(c => !hidden.has(c.key));

  const lines: Line[] = useMemo(() => stocks.flatMap(stock => stock.items.map(line => ({ stock, line, parts: parts[line.id] ?? [] }))), [stocks, parts]);
  const allParts = useMemo(() => lines.flatMap(l => l.parts), [lines]);

  const kpi = useMemo(() => {
    const t = (f: (p: StockPart) => number) => allParts.reduce((n, p) => n + f(p), 0);
    const count: Record<Tab, number> = { all: allParts.length, healthy: 0, watch: 0, reorder: 0, out: 0, pending: 0, reorder_list: 0 };
    for (const p of allParts) { count[partStatus(p)]++; if (toOrder(p) > 0) count.reorder_list++; }
    return {
      ordered: t(p => p.ordered), received: t(p => p.received ?? 0), onHand: t(onHand), used: t(used),
      reserved: t(p => p.reserved), available: t(available), count,
    };
  }, [allParts]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const keep = (p: StockPart) =>
      (tab === 'all' || (tab === 'reorder_list' ? toOrder(p) > 0 : partStatus(p) === tab)) &&
      (!q || `${p.itemCode} ${p.description} ${p.usedIn.join(' ')}`.toLowerCase().includes(q));
    const lineMatches = (l: Line) => !!q && `${l.stock.code} ${l.line.orderNo} ${l.line.vendor} ${l.line.pfCode}`.toLowerCase().includes(q);
    return lines
      .filter(l => !stockFilter || l.stock.id === stockFilter)
      .map(l => ({ ...l, parts: lineMatches(l) && tab === 'all' ? l.parts : l.parts.filter(keep) }))
      // With no filter on, an order with no items still shows (so items can be added to it).
      .filter(l => l.parts.length > 0 || (tab === 'all' && (!q || lineMatches(l))))
      .sort((a, b) => {
        const da = a.line.std ?? '', db = b.line.std ?? '';
        return sortBy === 'newest' ? db.localeCompare(da) : da.localeCompare(db);
      });
  }, [lines, query, stockFilter, tab, sortBy]);

  const editingLine = editing ? lines.find(l => l.line.id === editing.lineId) : null;
  // The bands stay as wide as the visible table (not the whole scrolled width), so their buttons
  // are always on screen while the columns scroll sideways under them.
  const scroller = useRef<HTMLDivElement>(null);
  const [viewW, setViewW] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [shown.length > 0]);
  const toggleFold = (id: string) => setFolded(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <DialogPrimitive.Title className={cn('m-0 text-[24px] font-semibold leading-tight', HEADING)}>Stock Overview</DialogPrimitive.Title>
          <DialogPrimitive.Description className="m-0 text-[13px] text-ui-text-secondary">
            {lines.length} stock order{lines.length === 1 ? '' : 's'} · {allParts.length} item{allParts.length === 1 ? '' : 's'}
          </DialogPrimitive.Description>
        </div>
        <DialogPrimitive.Close render={<Button variant="ghost" size="icon-md" aria-label="Close" />}>
          <X aria-hidden />
        </DialogPrimitive.Close>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-5">
        {/* ── Quantities ── */}
        <dl className="m-0 grid shrink-0 grid-cols-2 overflow-hidden rounded-[8px] border border-ui-divider bg-ui-surface sm:grid-cols-3 xl:grid-cols-6">
          <Stat icon={Package} label="Ordered" value={kpi.ordered} />
          <Stat icon={LogIn} label="Received" value={kpi.received} />
          <Stat icon={Hourglass} label="On hand" value={kpi.onHand} />
          <Stat icon={Drill} label="Used" note="net of returns" value={kpi.used} />
          <Stat icon={BookmarkCheck} label="Reserved" value={kpi.reserved} />
          <Stat icon={CircleDashed} label="Available" value={kpi.available} strong />
        </dl>

        {/* ── Status filters (with counts) ── */}
        <div role="tablist" aria-label="Stock status" className="flex shrink-0 flex-wrap items-center gap-2">
          {FILTERS.map(f => {
            const on = tab === f.key;
            const n = kpi.count[f.key];
            const Icon = f.icon;
            return (
              <button
                key={f.key} type="button" role="tab" aria-selected={on} onClick={() => setTab(f.key)}
                className={cn(
                  'inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border px-3 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ui-focus-ring',
                  on ? cn('border-[var(--color-secondary-700)] bg-ui-selected-bg font-semibold dark:border-ui-heading', HEADING)
                    : 'border-ui-divider bg-ui-page-bg text-ui-body hover:bg-ui-hover-bg',
                )}
              >
                {Icon && <Icon size={15} aria-hidden style={{ color: f.tone ? toneFg(f.tone) : undefined }} />}
                {f.label}
                <span
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] px-1.5 text-[11px] font-semibold tabular-nums"
                  style={f.tone && n > 0 ? { background: toneBg(f.tone), color: toneFg(f.tone) } : { background: 'var(--ui-hover-bg)' }}
                >
                  {n}
                </span>
              </button>
            );
          })}
        </div>

        {/* ── Toolbar ── */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-[300px] max-w-full">
              <Search size={16} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ui-text-secondary" />
              <input
                type="search" aria-label="Search stock" placeholder="Search item, PF, vendor, project…" value={query} onChange={e => setQuery(e.target.value)}
                className="h-9 w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg pl-[34px] pr-2.5 text-[13px] text-ui-heading outline-none placeholder:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ui-focus-ring"
              />
            </div>
            <Select
              aria-label="Stock order"
              className="h-9 w-auto rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-3 text-[13px] font-medium text-ui-heading dark:rounded-[6px] dark:border-[var(--ui-input-border)] dark:bg-ui-input-bg [&_svg]:size-3.5"
              value={stockFilter} onValueChange={v => setStockFilter(v ?? '')}
              options={[{ value: '', label: 'All stock orders' }, ...stocks.map(s => ({ value: s.id, label: s.code }))]}
            />
          </div>
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <ArrowDownUp aria-hidden className="pointer-events-none absolute left-3 top-1/2 z-[1] size-3.5 -translate-y-1/2 text-ui-heading" />
              <Select
                aria-label="Sort"
                className="h-9 w-auto rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg pl-[34px] pr-3 text-[13px] font-medium text-ui-heading dark:rounded-[6px] dark:border-[var(--ui-input-border)] dark:bg-ui-input-bg dark:pl-[34px] [&_svg]:size-3.5"
                value={sortBy} onValueChange={v => setSortBy((v ?? 'newest') as 'newest' | 'oldest')}
                options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]}
              />
            </div>
            <ColumnsMenu hidden={hidden} onToggle={k => setHidden(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; })} />
          </div>
        </div>

        {/* ── Table (the Production Board's look) ── */}
        {lines.length === 0 ? (
          <EmptyState boxed icon={<PackageOpen />} title="No stock orders yet" description="Add lines to a stock in Trust Stock, then track their items here." />
        ) : shown.length === 0 ? (
          <EmptyState boxed icon={<Search />} title="Nothing here" description="No items match this filter or search." />
        ) : (
          <div ref={scroller} className="min-h-0 flex-1 overflow-auto rounded-[8px] border border-ui-divider">
            <table className="w-full min-w-max table-fixed border-separate border-spacing-0">
              <colgroup>{cols.map(c => <col key={c.key} style={{ width: c.w }} />)}</colgroup>
              <thead>
                <tr>
                  {cols.map(c => (
                    <th key={c.key} scope="col" className={cn('sticky top-0 z-20 h-[44px] whitespace-nowrap border-b border-r border-ui-divider bg-ui-surface px-2.5 text-[12px] font-semibold text-ui-heading last:border-r-0', c.num ? 'text-right' : 'text-left')}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              {shown.map(l => {
                const isFolded = folded.has(l.line.id);
                const Chevron = isFolded ? ChevronRight : ChevronDown;
                const band = { background: toneBg('n2'), color: toneFg('n2') };
                return (
                  <tbody key={l.line.id}>
                    <tr>
                      <td colSpan={cols.length} className="border-b border-ui-divider p-0" style={band}>
                        <div className="sticky left-0 flex items-center gap-3 px-2 py-2" style={{ width: viewW || undefined }}>
                          <button
                            type="button" onClick={() => toggleFold(l.line.id)} aria-expanded={!isFolded}
                            aria-label={`${isFolded ? 'Expand' : 'Collapse'} ${l.stock.code} ${l.line.pfCode}`}
                            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent text-inherit hover:bg-black/5 dark:hover:bg-white/10"
                          >
                            <Chevron size={20} aria-hidden />
                          </button>
                          <span className="flex min-w-0 flex-col leading-tight">
                            <span className="text-[15px] font-semibold">{l.stock.code}</span>
                            <span className="text-[11px] opacity-80">{l.parts.length} item{l.parts.length === 1 ? '' : 's'}</span>
                          </span>
                          <BandField label="PF" value={l.line.orderNo || l.line.pfCode || '—'} />
                          {l.line.vendor && <BandField label="Vendor" value={l.line.vendor} />}
                          {l.line.std && <BandField label="Date" value={fmtDay(l.line.std)} />}
                          <span className="ml-auto flex items-center gap-2 pr-1">
                            {canEdit && (
                              <Button variant="outline" size="sm" className="bg-ui-page-bg" onClick={() => setEditing({ lineId: l.line.id, part: null })}>
                                <Plus aria-hidden /> Add item
                              </Button>
                            )}
                            {l.line.pdfPath ? (
                              <Button variant="primary" size="sm" onClick={() => setPdf({ id: l.line.id, name: l.line.pdfPath!.split('/').pop() ?? 'PF.pdf' })}>
                                <FileText aria-hidden /> View PDF
                              </Button>
                            ) : (
                              <span className="px-2 text-[12px] opacity-70">No PDF</span>
                            )}
                          </span>
                        </div>
                      </td>
                    </tr>
                    {!isFolded && (l.parts.length === 0 ? (
                      <tr><td colSpan={cols.length} className={cn(TD, 'border-r-0 text-ui-text-secondary')}>No items yet.</td></tr>
                    ) : l.parts.map(p => (
                      <PartRow key={p.id} part={p} stockCode={l.stock.code} cols={cols}
                        onPatch={patch => patchPart(l.line.id, p.id, patch)} canEdit={canEdit}
                        onEdit={() => canEdit && setEditing({ lineId: l.line.id, part: p })} />
                    )))}
                  </tbody>
                );
              })}
            </table>
          </div>
        )}
      </div>

      {pdf && (
        <FileViewer viewOnly viewBase={`/api/trust-stock/items/${pdf.id}/pdf`} files={[{ name: pdf.name, path: '', size: null }]}
          index={0} onIndex={() => {}} onClose={() => setPdf(null)} getLink={() => Promise.reject(new Error('View only'))} formatBytes={() => ''} />
      )}

      <PartDialog
        open={!!editing && !!editingLine}
        onOpenChange={o => { if (!o) setEditing(null); }}
        title={editingLine ? `${editingLine.stock.code} · ${editingLine.line.orderNo || editingLine.line.pfCode}` : ''}
        part={editing?.part ?? null}
        onSave={p => editing && savePart(editing.lineId, p)}
        onRemove={canDelete ? (id => editing && removePart(editing.lineId, id)) : undefined}
      />
    </>
  );
}

function Stat({ icon: Icon, label, note, value, strong }: { icon: LucideIcon; label: string; note?: string; value: number; strong?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3 border-b border-r border-ui-divider px-4 py-3 xl:border-b-0 xl:last:border-r-0">
      <span aria-hidden className={cn('grid size-10 shrink-0 place-items-center rounded-[8px]', strong ? 'bg-[var(--color-secondary-700)] text-white dark:bg-primary-50 dark:text-primary-950' : cn('bg-ui-selected-bg', HEADING))}>
        <Icon size={20} strokeWidth={1.6} />
      </span>
      <div className="flex min-w-0 flex-col">
        <dt className="truncate text-[12px] text-ui-text-secondary">{label}{note && <span className="text-[11px]"> · {note}</span>}</dt>
        <dd className={cn('m-0 text-[22px] font-semibold leading-tight tabular-nums', HEADING)}>{value.toLocaleString('en-US')}</dd>
      </div>
    </div>
  );
}

function BandField({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex min-w-0 flex-col border-l border-current/20 pl-3 leading-tight">
      <span className="text-[10px] font-medium uppercase tracking-wide opacity-70">{label}</span>
      <span className="truncate text-[13px] font-semibold">{value}</span>
    </span>
  );
}

function NumberBox({ value, onChange, label, nullable, disabled }: { value: number | null; onChange: (v: number | null) => void; label: string; nullable?: boolean; disabled?: boolean }) {
  return (
    <input
      type="number" min="0" inputMode="numeric" aria-label={label}
      value={value ?? ''} placeholder={nullable ? '—' : '0'} disabled={disabled}
      onChange={e => onChange(e.target.value === '' ? (nullable ? null : 0) : Math.max(0, Number(e.target.value) || 0))}
      onClick={e => e.stopPropagation()}
      className="h-7 w-[56px] rounded-[4px] border border-[var(--ui-input-border)] bg-ui-input-bg px-1.5 text-right text-[12px] tabular-nums text-ui-heading outline-none [appearance:textfield] focus-visible:outline-2 focus-visible:outline-ui-focus-ring disabled:border-transparent disabled:bg-transparent [&::-webkit-inner-spin-button]:appearance-none"
    />
  );
}

const dash = <span className="text-ui-text-secondary">—</span>;

function PartRow({ part: p, stockCode, cols, onPatch, onEdit, canEdit }: {
  part: StockPart; stockCode: string; cols: typeof COLUMNS; onPatch: (patch: Partial<StockPart>) => void; onEdit: () => void; canEdit: boolean;
}) {
  const status = partStatus(p);
  const st = STATUS[status];
  const order = toOrder(p);
  const cell = (k: ColKey): ReactNode => {
    switch (k) {
      case 'stock': return <span className={cn('font-semibold', HEADING)}>{stockCode}</span>;
      case 'itemCode': return (
        <button type="button" onClick={onEdit} disabled={!canEdit} title={p.itemCode}
          className={cn('max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left text-[13px] font-semibold underline-offset-2 hover:underline disabled:cursor-default disabled:no-underline', HEADING)}
          aria-label={`Edit ${p.itemCode}`}>
          {p.itemCode}
        </button>
      );
      case 'description': return <span className="block truncate" title={p.description}>{p.description || '—'}</span>;
      case 'dimensions': {
        // Typed values first; otherwise what the description says ("D=32.5\"-W=40\"-H=32.75\"").
        const fromText = dimsFromText(p.description);
        const d = [p.depth || fromText.depth, p.width || fromText.width, p.height || fromText.height];
        return d.some(Boolean) ? <span className="tabular-nums" title="Depth × Width × Height">{d.map(x => x || '—').join(' × ')}</span> : dash;
      }
      case 'ordered': return p.ordered;
      case 'received': return <NumberBox label={`Confirmed received for ${p.itemCode}`} value={p.received} nullable disabled={!canEdit} onChange={v => onPatch({ received: v })} />;
      case 'target': return <NumberBox label={`Target stock for ${p.itemCode}`} value={p.target} disabled={!canEdit} onChange={v => onPatch({ target: v ?? 0 })} />;
      case 'taken': return p.taken || dash;
      case 'returned': return p.returned || dash;
      case 'onHand': return onHand(p);
      case 'reserved': return p.reserved || dash;
      case 'available': return <span className={cn('font-semibold', HEADING)}>{available(p)}</span>;
      case 'remaining': {
        if (p.received == null) return dash;
        const pct = Math.max(0, Math.min(100, remainingPct(p)));
        return (
          <span className="flex items-center gap-2">
            <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-ui-divider">
              <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: toneFg(st.tone) }} />
            </span>
            <span className="w-9 text-right tabular-nums">{pct}%</span>
          </span>
        );
      }
      case 'reorderAt': return (
        <span className="flex items-center gap-1.5">
          <NumberBox label={`Reorder at percent for ${p.itemCode}`} value={p.reorderAt} disabled={!canEdit} onChange={v => onPatch({ reorderAt: Math.min(100, v ?? 0) })} />
          <span>%</span>
          <span className="text-[11px] text-ui-text-secondary">≤ {reorderPcs(p)} pcs</span>
        </span>
      );
      case 'order': return order > 0 ? <ToneChip tone="t7">{order}</ToneChip> : dash;
      case 'status': return <ToneChip tone={st.tone} icon={st.icon}>{st.label}</ToneChip>;
      case 'usedIn': return p.usedIn.length
        ? <span className="truncate" title={p.usedIn.join('\n')}>{p.usedIn.length} project{p.usedIn.length === 1 ? '' : 's'}</span>
        : dash;
    }
  };
  return (
    <tr className="group">
      {cols.map(c => (
        <td key={c.key} className={cn(TD, 'h-[48px] py-1.5 group-hover:bg-ui-hover-bg last:border-r-0', c.num && 'text-right tabular-nums')}>{cell(c.key)}</td>
      ))}
    </tr>
  );
}

function ColumnsMenu({ hidden, onToggle }: { hidden: Set<ColKey>; onToggle: (k: ColKey) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(o => !o)}
        className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-3 text-[13px] font-medium text-ui-heading"
      >
        <Eye size={14} aria-hidden /> Columns <ChevronDown size={14} aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-10 mt-1 flex max-h-[360px] w-56 flex-col overflow-y-auto rounded-[6px] border border-ui-divider bg-ui-surface-elevated p-1.5 shadow-03">
          {COLUMNS.map(c => (
            <label key={c.key} className="flex h-8 cursor-pointer items-center gap-2 rounded-[4px] px-2 text-[13px] text-ui-body hover:bg-ui-hover-bg">
              <Checkbox checked={!hidden.has(c.key)} onCheckedChange={() => onToggle(c.key)} disabled={c.key === 'itemCode'} />
              {c.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Add / edit an item ─────────────────────────────────────────────────────────────────────
const blankPart = (): StockPart => ({
  id: newId(), itemCode: '', description: '', depth: '', width: '', height: '', ordered: 0, received: null,
  target: 0, taken: 0, returned: 0, reserved: 0, reorderAt: 25, usedIn: [],
});

function PartDialog({ open, onOpenChange, title, part, onSave, onRemove }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; part: StockPart | null;
  onSave: (p: StockPart) => void; onRemove?: (id: string) => void;
}) {
  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="lg" title={part ? 'Edit item' : 'Add item'} description={title}>
        {open && <PartForm key={part?.id ?? 'new'} part={part} onDone={() => onOpenChange(false)} onSave={onSave} onRemove={onRemove} />}
      </ModalContent>
    </Modal>
  );
}

function PartForm({ part, onDone, onSave, onRemove }: { part: StockPart | null; onDone: () => void; onSave: (p: StockPart) => void; onRemove?: (id: string) => void }) {
  const [v, setV] = useState<StockPart>(() => part ?? blankPart());
  const uid = useId();
  const put = <K extends keyof StockPart>(k: K, val: StockPart[K]) => setV(prev => ({ ...prev, [k]: val }));
  const num = (k: 'ordered' | 'target', label: string) => (
    <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ui-heading">
      {label}
      <Input type="number" min="0" inputMode="numeric" value={v[k] || ''} placeholder="0" onChange={e => put(k, Math.max(0, Number(e.target.value) || 0))} />
    </label>
  );
  const canSave = !!v.itemCode.trim();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    onSave({ ...v, itemCode: v.itemCode.trim(), description: v.description.trim() });
    onDone();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ui-heading">
          Item code
          <Input value={v.itemCode} onChange={e => put('itemCode', e.target.value)} required autoFocus placeholder="e.g. FA20" />
        </label>
        <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ui-heading">
          Confirmed received
          <Input type="number" min="0" value={v.received ?? ''} placeholder="Not verified yet"
            onChange={e => put('received', e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0))} />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ui-heading">
        Description
        <Input value={v.description} onChange={e => put('description', e.target.value)} />
      </label>
      <div className="grid grid-cols-3 gap-3">
        {(['depth', 'width', 'height'] as const).map(k => (
          <label key={k} className="flex flex-col gap-1.5 text-[12px] font-medium capitalize text-ui-heading">
            {k}
            <Input value={v[k]} onChange={e => put(k, e.target.value)} placeholder={'25.5"'} />
          </label>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {num('ordered', 'Ordered')}
        {num('target', 'Target stock')}
        {(['taken', 'returned', 'reserved'] as const).map(k => (
          <div key={k} className="flex flex-col gap-1.5 text-[12px] font-medium capitalize text-ui-heading">
            {k}
            <span className="flex h-9 items-center rounded-[6px] bg-ui-hover-bg px-2.5 text-[13px] font-normal text-ui-body" title="From the stock movements">{v[k]}</span>
          </div>
        ))}
        <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ui-heading">
          Reorder at %
          <Input type="number" min="0" max="100" value={v.reorderAt} onChange={e => put('reorderAt', Math.min(100, Math.max(0, Number(e.target.value) || 0)))} />
        </label>
      </div>
      <div className="flex flex-col gap-1.5 text-[12px] font-medium text-ui-heading">
        Used in projects
        <p id={`${uid}-used`} className="m-0 text-[13px] font-normal text-ui-body">{v.usedIn.length ? v.usedIn.join(', ') : 'Not used yet'}</p>
      </div>
      <div className="-mx-5 flex flex-wrap items-center justify-end gap-2 border-t border-ui-divider px-5 pt-4">
        <p className="m-0 mr-auto text-[11px] text-ui-text-secondary">Taken, returned and reserved follow the stock movements.</p>
        {part && onRemove && <Button type="button" variant="ghost-destructive" onClick={() => { onRemove(part.id); onDone(); }}>Remove item</Button>}
        <Button type="button" variant="secondary" className={modalSecondaryButtonClass} onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={!canSave}>{part ? 'Save' : 'Add item'}</Button>
      </div>
    </form>
  );
}
