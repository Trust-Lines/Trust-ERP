'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import { Filter, FolderOutput, Loader2, Maximize2, Pencil, Plus, Search, X } from 'lucide-react';
import { useGrowFullscreen } from './useGrowFullscreen';
import { toast } from 'sonner';
import { OperationalBoard } from './OperationalBoard';
import { MultiFilter, type FilterOption } from './MultiFilter';
import {
  ManageGroupsModal, QUICK_LABEL, QuickChips, TodoModal, makeQuickMatcher, useProductionFlags, type QuickToken,
} from './ProductionFlags';
import { PageCrumbs } from '@/components/platform/shared/PageCrumbs';
import { QuickProjectForm } from '@/components/platform/projects/QuickProjectForm';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { RequiredField } from '@/lib/settings/projectRequired';
import { CreateBlockPanel } from './CreateBlockPanel';
import { useTrustLive } from './useTrustLive';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { cn } from '@/lib/utils';
import type { ProductionAccess } from '@/lib/production/access';
import { STATUS_OPTIONS, normalizeStatus } from '@/lib/production/statuses';
import { paymentState } from '@/lib/production/paymentsAccounting';
import {
  DEFAULT_VISIBLE_COLUMNS, TYPE_ORDER, buildSectionsFromProjects,
  type PItem, type PProject, type PSection,
} from '@/lib/production/boardModel';

const TABS = ['Projects', 'Missing Extra', 'Direct Orders'] as const;
type Tab = typeof TABS[number];
const TAB_KIND: Record<Tab, 'project' | 'missing_extra' | 'direct_order'> = { 'Projects': 'project', 'Missing Extra': 'missing_extra', 'Direct Orders': 'direct_order' };

const PROJECT_TOTAL_RATE = 41.23;

type BoardData = Record<Tab, PProject[]>;
const EMPTY: BoardData = { 'Projects': [], 'Direct Orders': [], 'Missing Extra': [] };

// Trust System filter bar: every filter is row based and they combine with AND; picks inside one
// filter are OR. Half is per project. A project with no rows left is hidden. Nothing is saved.
// Payments adds QuickBook (done / not done) and Payment (USD paid against PF/USD).
type FilterKey = 'vendor' | 'type' | 'status' | 'container' | 'quickbook' | 'payment' | 'half';
const FILTER_LABEL: Record<FilterKey, string> = { vendor: 'Vendor', type: 'Type', status: 'Status', container: 'Container', quickbook: 'QuickBook', payment: 'Payment', half: 'Half' };
const PAY_ONLY: FilterKey[] = ['quickbook', 'payment'];
const QB_OPTS = [{ value: 'done', label: 'Done' }, { value: 'not_done', label: 'Not done' }];
const PAYMENT_OPTS = [{ value: 'not_paid', label: 'Not paid' }, { value: 'partially_paid', label: 'Partially paid' }, { value: 'fully_paid', label: 'Fully paid' }];
const noFilters = (): Record<FilterKey, Set<string>> => ({ vendor: new Set(), type: new Set(), status: new Set(), container: new Set(), quickbook: new Set(), payment: new Set(), half: new Set() });
// Quick chips that exist on the Projects tab only.
const PROJECTS_ONLY: QuickToken[] = ['TODO', 'FOLLOWUP', 'GROUPS'];

const halfToken = (p: PProject) => (p.halfOfYear && p.halfYear ? `${p.halfYear}:${p.halfOfYear}` : 'UNASSIGNED');
const halfLabel = (t: string) => (t === 'UNASSIGNED' ? 'Unassigned' : `${t.split(':')[0]} ${t.endsWith('FIRST_HALF') ? 'First Half' : 'Second Half'}`);
const containerKey = (s: string | null | undefined) => String(s ?? '').trim().toLowerCase();
const statusLabel = new Map(STATUS_OPTIONS.map(o => [o.value, o.label]));

/** What + Add Project's side panel needs (T-ERP's new-project form); absent without "Open new projects". */
export interface NewProjectSetup { required: RequiredField[]; currentUserId: string; tlinesPms: { id: string; name: string }[]; trustlinesPms: { id: string; name: string }[] }

export function ProductionClient({ access, newProject, mode = 'production', canEditPayments = false }: {
  access: ProductionAccess; newProject?: NewProjectSetup;
  /** Payments: may type into the accounting cells (Roles page → "Edit payments"). */
  canEditPayments?: boolean;
  /** 'payments': the Payments page — the same board, read only, with the accounting tables. */
  mode?: 'production' | 'payments';
}) {
  const payMode = mode === 'payments';
  // Tabs the role may open (Roles page → Production Board).
  const tabs = TABS.filter(t => (t === 'Projects' ? access.tabProjects : t === 'Missing Extra' ? access.tabMissingExtra : access.tabDirectOrders));
  const [activeTab, setActiveTab] = useState<Tab>(tabs[0] ?? 'Projects');
  // + Add Project / + Create Missing/Extra / + Create Direct Order side panels.
  const [creating, setCreating] = useState<null | 'project' | 'missing_extra' | 'direct_order'>(null);
  const [exporting, setExporting] = useState(false);
  const [data, setData]   = useState<BoardData | null>(null);
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState(noFilters);
  const [quick, setQuick] = useState<Set<QuickToken>>(new Set());
  const [todoOpen, setTodoOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [vendors, setVendors] = useState<{ id: string; code: string | null; name: string }[]>([]);
  // Half toolbar: selected projects / cases (by id), the year to assign.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [otherYear, setOtherYear] = useState('');
  // Year quick pick (Trust System): last year, this year, next year, the year after; or Other.
  const quickYears = useMemo(() => { const y = new Date().getFullYear(); return [y - 1, y, y + 1, y + 2]; }, []);
  const [halfBusy, setHalfBusy] = useState(false);
  const [halfError, setHalfError] = useState('');
  const pf = useProductionFlags();
  const projectsTab = activeTab === 'Projects';
  const toggleQuick = (t: QuickToken) => setQuick(prev => { const n = new Set(prev); if (n.has(t)) n.delete(t); else n.add(t); return n; });

  const load = useCallback(async () => {
    try {
      const res  = await fetch(payMode ? '/api/production/board?payments=1' : '/api/production/board', { cache: 'no-store' });
      if (!res.ok) throw new Error('board');
      const json = await res.json() as { projects?: PProject[]; directOrders?: PProject[]; missingExtra?: PProject[] };
      setData({
        'Projects':      json.projects     ?? [],
        'Direct Orders': json.directOrders ?? [],
        'Missing Extra': json.missingExtra ?? [],
      });
    } catch {
      setData(EMPTY);
    }
  }, [payMode]);

  useEffect(() => { void load(); }, [load]);
  // Two-way Trust link: a change in the Trust System shows here within seconds.
  useTrustLive(() => { void load(); });
  useEffect(() => {
    void fetch('/api/production/vendors').then(r => (r.ok ? r.json() : null)).then(r => { if (r?.vendors) setVendors(r.vendors); }).catch(() => {});
  }, []);

  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    const iv = setInterval(() => { if (!document.hidden) void load(); }, 30000);
    return () => { window.removeEventListener('focus', onFocus); clearInterval(iv); };
  }, [load]);

  const sectionsByTab = useMemo(() => ({
    'Projects':      buildSectionsFromProjects((data ?? EMPTY)['Projects']),
    'Direct Orders': buildSectionsFromProjects((data ?? EMPTY)['Direct Orders']),
    'Missing Extra': buildSectionsFromProjects((data ?? EMPTY)['Missing Extra']),
  } satisfies Record<Tab, PSection[]>), [data]);

  async function handleExport() {
    setExporting(true);
    const date = new Date().toISOString().slice(0, 10);
    const visibleColumns = access.viewMoney && access.viewPf ? undefined : DEFAULT_VISIBLE_COLUMNS.filter(c =>
      (access.viewMoney || !['pfUsd', 'pfTl', 'invoice', 'invoiceTl'].includes(c)) && (access.viewPf || (c !== 'pfCode' && c !== 'pfSignStatus')));
    try {
      // exceljs is large — load it only when someone actually exports.
      const { exportBoardSheet, exportProjectsWorkbook } = await import('@/lib/excel/projectsExcelExport');
      if (activeTab === 'Projects') {
        await exportProjectsWorkbook({
          projects:     sectionsByTab['Projects'],
          directOrders: sectionsByTab['Direct Orders'],
          missingExtra: sectionsByTab['Missing Extra'],
          projectTotalRate: PROJECT_TOTAL_RATE,
          filename: `Operational_Board_${date}.xlsx`,
          visibleColumns, skipProjectTotal: !access.viewMoney,
        });
        toast.success(access.viewMoney ? 'Excel exported — 4 sheets (Projects, Missing & Extra, Direct Orders, Project Total)' : 'Excel exported');
      } else if (activeTab === 'Missing Extra') {
        await exportBoardSheet({ sheetName: 'Missing & Extra', sections: sectionsByTab['Missing Extra'], filename: `Missing_Extra_${date}.xlsx`, visibleColumns });
        toast.success('Excel exported');
      } else {
        await exportBoardSheet({ sheetName: 'Direct Orders', sections: sectionsByTab['Direct Orders'], filename: `Direct_Orders_${date}.xlsx`, visibleColumns });
        toast.success('Excel exported');
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    } finally { setExporting(false); }
  }

  const tabSections = sectionsByTab[activeTab];
  const tabItems = useMemo(() => tabSections.flatMap(s => s.projects.flatMap(p => p.items || [])), [tabSections]);

  // ── Filter options ──
  const options = useMemo<Record<FilterKey, FilterOption[]>>(() => {
    const custom = [...new Set(tabItems.map(i => i.type ?? '').filter(t => t && !TYPE_ORDER.includes(t)))].sort();
    const containers = new Map<string, string>();
    for (const i of tabItems) { const k = containerKey(i.containerNo); if (k && !containers.has(k)) containers.set(k, String(i.containerNo).trim()); }
    const cNum = (s: string) => { const m = s.match(/^container\s*(\d+)$/i); return m ? Number(m[1]) : null; };
    const containerOpts = [...containers.entries()].sort(([, a], [, b]) => {
      const na = cNum(a), nb = cNum(b);
      if (na !== null && nb !== null) return na - nb;
      if (na !== null) return -1;
      if (nb !== null) return 1;
      return a.localeCompare(b);
    }).map(([value, label]) => ({ value, label }));
    const halves = [...new Set(tabSections.flatMap(s => s.projects.map(halfToken)))].sort((a, b) => (a === 'UNASSIGNED' ? 1 : b === 'UNASSIGNED' ? -1 : a.localeCompare(b)));
    return {
      vendor: vendors.map(v => ({ value: v.id, label: v.code ? `${v.code} - ${v.name}` : v.name })),
      type: [...TYPE_ORDER, ...custom].map(t => ({ value: t, label: t })),
      status: STATUS_OPTIONS.map(o => ({ value: o.value, label: o.label })),
      container: containerOpts,
      half: halves.map(t => ({ value: t, label: halfLabel(t) })),
      quickbook: QB_OPTS,
      payment: PAYMENT_OPTS,
    };
  }, [tabItems, tabSections, vendors]);

  const activeQuick = useMemo(() => new Set([...quick].filter(t => projectsTab || !PROJECTS_ONLY.includes(t))), [quick, projectsTab]);

  // ── Filtering + search ──
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const anyFilter = (Object.keys(sel) as FilterKey[]).some(k => sel[k].size) || activeQuick.size;
    let out = tabSections;
    if (anyFilter) {
      const quickOk = makeQuickMatcher(activeQuick, pf.flags, pf.groups);
      const rowOk = (i: PItem) => (
        (!sel.vendor.size || (!!i.vendorId && sel.vendor.has(i.vendorId)))
        && (!sel.type.size || sel.type.has(i.type ?? ''))
        && (!sel.status.size || sel.status.has(normalizeStatus(i.status)))
        && (!sel.container.size || sel.container.has(containerKey(i.containerNo)))
        && (!sel.quickbook.size || sel.quickbook.has(i.quickBook ? 'done' : 'not_done'))
        && (!sel.payment.size || sel.payment.has(paymentState(i)))
        && quickOk(i)
      );
      out = out.map(s => ({
        ...s,
        projects: s.projects
          .filter(p => !sel.half.size || sel.half.has(halfToken(p)))
          .map(p => ({ ...p, items: (p.items || []).filter(rowOk) }))
          .filter(p => p.items.length > 0),
      }));
    }
    // Search: project number only — exact, then "starts with", then "contains"; regions stay.
    if (q) {
      const rank = (p: PProject) => { const n = String(p.projectNo).toLowerCase(); return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : -1; };
      out = out.map(s => ({
        ...s,
        projects: s.projects.map((p, i) => ({ p, r: rank(p), i })).filter(x => x.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.p),
      }));
    }
    return out;
  }, [tabSections, search, sel, activeQuick, pf.flags, pf.groups]);

  // ── Groups view: bands per PF group, projects by rank, only the group's types ──
  const grouped = projectsTab && activeQuick.has('GROUPS');
  const { sections, groupRanks } = useMemo(() => {
    const ranks = new Map<string, number>();
    if (!grouped) return { sections: filtered, groupRanks: ranks };
    const byId = new Map(filtered.flatMap(s => s.projects).filter(p => p.id).map(p => [p.id!, p]));
    const out: PSection[] = [...pf.groups].sort((a, b) => a.number - b.number).map(g => {
      const order: string[] = [];
      const types = new Map<string, Set<string>>();
      for (const m of [...g.members].sort((a, b) => a.rank - b.rank)) {
        if (!order.includes(m.projectId)) order.push(m.projectId);
        types.set(m.projectId, (types.get(m.projectId) ?? new Set()).add(m.type.toLowerCase()));
        ranks.set(`${g.number}|${m.projectId}|${m.type.toLowerCase()}`, m.rank);
      }
      const projects = order.map(id => {
        const p = byId.get(id);
        if (!p) return null;
        return { ...p, items: (p.items || []).filter(i => types.get(id)!.has(String(i.type ?? '').toLowerCase())) };
      }).filter((p): p is PProject => !!p && p.items.length > 0);
      return { label: `Group ${g.number}`, group: g.number, projects };
    }).filter(s => s.projects.length > 0);
    return { sections: out, groupRanks: ranks };
  }, [grouped, filtered, pf.groups]);

  const visibleProjects = useMemo(() => [...new Map(sections.flatMap(s => s.projects).filter(p => p.id).map(p => [p.id!, p])).values()], [sections]);
  const projectCount = visibleProjects.length;
  const regionCount = sections.filter(s => s.projects.length > 0).length;

  // ── Active filter chips ──
  const chips: { id: string; label: string; clear: () => void }[] = [
    ...(Object.keys(sel) as FilterKey[]).flatMap(k => [...sel[k]].map(v => ({
      id: `${k}:${v}`,
      label: k === 'vendor' ? (vendors.find(x => x.id === v)?.code ?? 'Vendor') : k === 'status' ? (statusLabel.get(v) ?? v)
        : k === 'half' ? halfLabel(v) : k === 'quickbook' ? (QB_OPTS.find(o => o.value === v)?.label ?? v)
        : k === 'payment' ? (PAYMENT_OPTS.find(o => o.value === v)?.label ?? v) : k === 'container' ? (options.container.find(o => o.value === v)?.label ?? v) : v,
      clear: () => setSel(prev => { const n = new Set(prev[k]); n.delete(v); return { ...prev, [k]: n }; }),
    }))),
    ...[...activeQuick].map(t => ({ id: `q:${t}`, label: QUICK_LABEL[t], clear: () => toggleQuick(t) })),
  ];
  const clearAll = () => { setSel(noFilters()); setQuick(new Set()); };

  // ── Half toolbar ──
  useEffect(() => { setPicked(new Set()); setHalfError(''); }, [activeTab]);
  const allPicked = projectCount > 0 && visibleProjects.every(p => picked.has(p.id!));
  async function assignHalf(halfOfYear: 'FIRST_HALF' | 'SECOND_HALF' | null) {
    setHalfBusy(true); setHalfError('');
    const res = await fetch('/api/production/half', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: TAB_KIND[activeTab], ids: [...picked], halfOfYear, halfYear: halfOfYear ? year : null }),
    }).catch(() => null);
    setHalfBusy(false);
    if (!res?.ok) { setHalfError('Failed to assign half'); return; }
    setPicked(new Set());
    toast.success(halfOfYear ? `Assigned to ${year} ${halfOfYear === 'FIRST_HALF' ? 'First' : 'Second'} Half` : 'Half cleared');
    void load();
  }


  const fs = useGrowFullscreen<HTMLDivElement>();


  return (
    <div className="full-bleed-page flex w-full flex-col gap-[30px]" style={{ padding: '28px', boxSizing: 'border-box' }}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-[5px] leading-[1.35]">
          <PageCrumbs items={payMode
            ? [{ label: 'Finance', href: '/payments' }, { label: 'Payments', href: '/payments' }]
            : [{ label: 'Operations', href: '/production' }, { label: 'Production Board', href: '/production' }]} />
          <h1 className="m-0 text-[28px] font-semibold leading-[1.35] text-[var(--color-secondary-700)] dark:text-ui-heading">{payMode ? 'Payments' : 'Production Board'}</h1>
          <p className="m-0 text-[13px] text-ui-body">
            {activeTab} · {projectCount} project{projectCount === 1 ? '' : 's'} across {regionCount} {grouped ? 'group' : 'region'}{regionCount === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex items-center gap-4">
          {access.export && <button
            type="button" onClick={handleExport} disabled={exporting}
            className="inline-flex h-9 items-center gap-2 rounded-[6px] border border-[var(--color-secondary-700)] bg-transparent px-4 text-[13px] font-medium text-[var(--color-secondary-700)] disabled:opacity-70 dark:border-[#EEF2F6] dark:text-[#EEF2F6]"
          >
            {exporting ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <FolderOutput size={16} aria-hidden />}
            Export Excel
          </button>}
          {!payMode && (activeTab === 'Projects' ? !!newProject : access.createCases) && (
            <button type="button" onClick={() => setCreating(TAB_KIND[activeTab])}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-ui-btn-accent px-6 text-[13px] font-medium text-ui-btn-accent-fg hover:brightness-95">
              <Plus size={16} aria-hidden /> {activeTab === 'Projects' ? 'Add Project' : activeTab === 'Missing Extra' ? 'Create Missing/Extra' : 'Create Direct Order'}
            </button>
          )}
        </div>
      </div>

      <div className="flex h-12 items-stretch gap-8 border-b border-ui-divider">
        {tabs.map(tab => (
          <button
            key={tab} type="button" onClick={() => setActiveTab(tab)}
            className={cn(
              '-mb-px border-0 border-b-2 border-solid bg-transparent p-0 text-[13px]',
              activeTab === tab
                ? 'border-[var(--color-secondary-700)] font-semibold text-[var(--color-secondary-700)] dark:border-ui-heading dark:text-ui-heading'
                : 'border-transparent font-medium text-ui-text-secondary',
            )}
          >
            {tab === 'Missing Extra' ? 'Missing & Extra' : tab}
          </button>
        ))}
      </div>

      {/* The filter bar and the board: a button opens them full screen (they grow from here; X or Esc puts them back). */}
      <div ref={fs.ref} role={fs.full ? 'dialog' : undefined} aria-modal={fs.full || undefined} aria-label={fs.full ? 'Production Board, full screen' : undefined}
        className={cn('flex flex-col gap-[30px]', fs.full && 'fixed inset-0 z-[45] overflow-hidden bg-ui-page-bg px-6 pb-4')}>
      {/* The filter bar stays on top while the page scrolls. */}
      <div className="sticky top-0 z-40 -my-3 flex flex-col gap-2 bg-ui-page-bg py-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex h-9 w-[220px] items-center gap-2 rounded-[6px] border border-ui-input-border bg-ui-input-bg px-2.5">
            <Search size={16} aria-hidden className="shrink-0 text-ui-text-secondary" />
            <input
              aria-label="Search project number" placeholder="Search project..." value={search} onChange={e => setSearch(e.target.value)}
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-ui-body outline-none placeholder:text-ui-text-secondary"
            />
          </label>
          <span className="inline-flex items-center gap-1 px-1 text-[13px] font-medium text-ui-text-secondary"><Filter size={14} aria-hidden /> Filters</span>
          {(Object.keys(FILTER_LABEL) as FilterKey[]).filter(k => payMode || !PAY_ONLY.includes(k)).map(k => (
            <MultiFilter key={k} label={FILTER_LABEL[k]} options={options[k]} selected={sel[k]}
              onChange={next => setSel(prev => ({ ...prev, [k]: next }))} />
          ))}
          {projectsTab && !payMode && (
            <Menu>
              <MenuTrigger render={<Button size="toolbar" />}>
                <Pencil size={14} aria-hidden /> Edit
              </MenuTrigger>
              <MenuContent align="start" className="min-w-[220px]">
                {access.todo && <MenuItem onClick={() => setTodoOpen(true)}>Today&apos;s PFs &amp; Follow Up</MenuItem>}
                <MenuItem onClick={() => setGroupsOpen(true)}>Groups</MenuItem>
              </MenuContent>
            </Menu>
          )}
          {!payMode && <QuickChips tokens={quick} onToggle={toggleQuick} flags={pf.flags} groups={pf.groups} projectsTab={projectsTab} showPf={access.viewPf} />}
          <button type="button" onClick={fs.toggle} aria-label={fs.full ? 'Close full screen (Esc)' : 'Open the table full screen'} title={fs.full ? 'Close (Esc)' : 'Full screen'}
            className="ml-auto inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[6px] border border-ui-input-border bg-ui-input-bg text-ui-heading transition-colors hover:bg-ui-hover-bg">
            {fs.full ? <X size={18} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
          </button>
        </div>

        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {chips.map(c => (
              <span key={c.id} className="inline-flex items-center gap-1 rounded-[4px] bg-ui-selected-bg py-1 pl-2 pr-1 text-[12px] font-medium text-[var(--color-secondary-700)] dark:text-ui-heading">
                {c.label}
                <button type="button" aria-label={`Remove ${c.label} filter`} onClick={c.clear}
                  className="inline-flex size-4 cursor-pointer items-center justify-center rounded-[3px] border-0 bg-transparent text-current hover:bg-ui-hover-bg"><X size={12} aria-hidden /></button>
              </span>
            ))}
            <span className="ml-auto flex items-center gap-3">
              <Button size="sm" variant="ghost" onClick={clearAll}>Clear all</Button>
              <span className="text-[12px] text-ui-text-secondary">{chips.length} active filter{chips.length === 1 ? '' : 's'}</span>
            </span>
          </div>
        )}

        {/* Half toolbar (Trust System): opens only once projects are picked (right-click a project number →
            Select / Select all projects), so it isn't mistaken for a filter (GM 2026-12-30). */}
        {access.half && !payMode && picked.size > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-[6px] border border-ui-divider bg-ui-surface px-3 py-2 text-[12px] text-ui-body">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <Checkbox checked={allPicked} disabled={!projectCount}
                onCheckedChange={() => setPicked(allPicked ? new Set() : new Set(visibleProjects.map(p => p.id!)))} />
              Select All ({projectCount})
            </label>
            <span className="text-ui-text-secondary">{picked.size} selected</span>
            <span className="inline-flex items-center gap-1" role="group" aria-label="Year">
              <span className="mr-1 text-ui-text-secondary">Year</span>
              {quickYears.map(y => (
                <Button key={y} size="sm" variant={year === y && !otherYear ? 'primary' : 'outline'} aria-pressed={year === y && !otherYear}
                  onClick={() => { setYear(y); setOtherYear(''); }}>{y}</Button>
              ))}
              <input aria-label="Other year" placeholder="Other" inputMode="numeric" maxLength={4} value={otherYear}
                onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setOtherYear(v); if (v.length === 4) setYear(Number(v)); else if (!v) setYear(new Date().getFullYear()); }}
                className={cn('h-8 w-[64px] rounded-[4px] border bg-ui-input-bg px-2 text-[12px] text-ui-heading outline-none focus-visible:outline-2 focus-visible:outline-ui-focus-ring',
                  otherYear.length === 4 ? 'border-[var(--color-secondary-700)]' : 'border-[var(--ui-input-border)]')} />
            </span>
            <Button size="sm" disabled={!picked.size || halfBusy} onClick={() => void assignHalf('FIRST_HALF')}>Assign to {year} First Half</Button>
            <Button size="sm" variant="secondary" disabled={!picked.size || halfBusy} onClick={() => void assignHalf('SECOND_HALF')}>Assign to {year} Second Half</Button>
            <Button size="sm" variant="destructive" disabled={!picked.size || halfBusy} onClick={() => void assignHalf(null)}>Clear Half</Button>
            {halfError && <span role="alert" className="text-error-normal">{halfError}</span>}
            {picked.size > 0 && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { setPicked(new Set()); setHalfError(''); }}>Clear selection</Button>}
          </div>
        )}
      </div>

      {newProject && !payMode && (
        <Sheet open={creating === 'project'} onOpenChange={o => { if (!o) setCreating(null); }}>
          <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
            <SheetHeader><SheetTitle>Add Project</SheetTitle></SheetHeader>
            <div className="px-4 pb-6">
              {creating === 'project' && (
                <QuickProjectForm from="board" required={newProject.required} currentUserId={newProject.currentUserId}
                  tlinesPms={newProject.tlinesPms} trustlinesPms={newProject.trustlinesPms}
                  onCancel={() => setCreating(null)} onDone={() => { setCreating(null); void load(); }} />
              )}
            </div>
          </SheetContent>
        </Sheet>
      )}
      {access.createCases && !payMode && (['missing_extra', 'direct_order'] as const).map(k => (
        <CreateBlockPanel key={k} kind={k} open={creating === k} onOpenChange={o => setCreating(o ? k : null)} onCreated={() => void load()} />
      ))}
      {projectsTab && <TodoModal open={todoOpen} onOpenChange={setTodoOpen} flags={pf.flags} projects={(data ?? EMPTY)['Projects']} onChanged={() => void pf.reload()} />}
      {projectsTab && <ManageGroupsModal open={groupsOpen} onOpenChange={setGroupsOpen} groups={pf.groups} canEdit={access.groups} onChanged={() => void pf.reload()} />}

      {data === null ? (
        <div style={{ padding: 48, textAlign: 'center' }}>
          <Loader2 size={22} style={{ animation: 'spin 1s linear infinite', color: 'var(--fg-subtle)' }} />
        </div>
      ) : grouped && !pf.groups.length ? (
        <p className="m-0 rounded-[8px] border border-ui-divider p-8 text-center text-[13px] text-ui-text-secondary">No groups yet. Right-click a project number to create one.</p>
      ) : (
        <div className={cn('flex flex-col gap-4', fs.full && 'min-h-0 flex-1')}>
          <OperationalBoard sections={sections} access={access} fill={fs.full}
            groups={pf.groups} onGroupsChanged={() => void pf.reload()} onSaved={() => void load()}
            groupRanks={grouped ? groupRanks : undefined}
            payments={payMode}
            payEdit={payMode && canEditPayments}
            selection={access.half ? {
              selected: picked, visible: !payMode && picked.size > 0,
              toggle: id => { setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; }); },
              selectAll: () => setPicked(new Set(visibleProjects.map(p => p.id!))),
            } : undefined} />
        </div>
      )}
      </div>
    </div>
  );
}

