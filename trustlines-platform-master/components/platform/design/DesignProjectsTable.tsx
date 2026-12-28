'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDown, ArrowUp, Calendar, Layers, MapPin, Palette, Plus, Search, UserRoundPen,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { InlineNotice } from '@/components/ui/inline-notice';
import { Select as FilterSelect } from '@/components/ui/select';
import {
  DESIGN_STAGES, DESIGN_STAGE_LABEL, SERVICE_LINE_SHORT,
  compareProjectNo, type DesignRow, type DesignStage,
} from '@/lib/design/designProjects';
import { DESIGN_STAGE_ICON, DESIGN_STAGE_TONE, REGION_COLOR, REGION_SHORT } from '@/components/platform/design/designTones';
import { DesignCardView } from '@/components/platform/design/DesignCardView';

interface Person { id: string; full_name: string }
interface Props {
  rows: DesignRow[];
  people: Person[];
  canEdit: boolean;
  notReady: string | null;
  today: string;
  /** When the Design server folders were last read (Dropbox Matching scan). */
  scannedAt: string | null;
}

const PAGE_SIZES = [25, 50, 100];

// Same controls as Supply → Projects (ProjectsTableClient).
const CONTROL = 'relative inline-flex h-10 shrink-0 items-center gap-2 rounded-[6px] border border-ui-input-border bg-ui-input-bg px-3 text-[13px] font-medium text-[var(--color-secondary-700)] dark:text-ui-heading [&>svg]:size-3.5 [&>svg]:shrink-0';
const CHIP_SELECT = 'h-full w-auto gap-2 border-0 bg-transparent px-0 text-[13px] font-medium text-inherit hover:border-0 dark:rounded-none dark:border-0 dark:bg-transparent dark:px-0 dark:text-inherit [&_svg]:size-3.5';
const TH_CLS = 'h-[46px] whitespace-nowrap px-2.5 text-left text-[12px] font-semibold leading-[1.4] text-ui-body';
const PAGE_BTN = 'inline-flex h-[34px] items-center justify-center rounded-[6px] border border-ui-input-border bg-ui-input-bg px-[14px] text-[13px] font-semibold text-[var(--color-secondary-700)] disabled:opacity-50 dark:text-ui-heading';

function openChipSelect(e: React.MouseEvent<HTMLDivElement>) {
  if ((e.target as Element).closest('[data-slot=select-trigger]')) return;
  e.currentTarget.querySelector<HTMLElement>('[data-slot=select-trigger]')?.click();
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function daysSince(iso: string, today: string): number {
  return Math.max(0, Math.floor((new Date(`${today}T00:00:00`).getTime() - new Date(iso.slice(0, 10) + 'T00:00:00').getTime()) / 86400000));
}

export function DesignProjectsTable({ rows, people, canEdit, notReady, today, scannedAt }: Props) {
  const router = useRouter();
  const [line, setLine] = useState('');
  const [stage, setStage] = useState<DesignStage | ''>('');
  const [query, setQuery] = useState('');
  const [designer, setDesigner] = useState('');
  const [region, setRegion] = useState('');
  const [sortDesc, setSortDesc] = useState(true);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const nameOf = useMemo(() => new Map(people.map(p => [p.id, p.full_name])), [people]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(DESIGN_STAGES.map(s => [s, 0])) as Record<DesignStage, number>;
    for (const r of rows) c[r.stage]++;
    return c;
  }, [rows]);
  const designersInUse = useMemo(
    () => [...new Set(rows.flatMap(r => r.designerIds))].filter(id => nameOf.has(id)).sort((a, b) => nameOf.get(a)!.localeCompare(nameOf.get(b)!)),
    [rows, nameOf],
  );
  const regions = useMemo(() => [...new Set(rows.map(r => r.region).filter(Boolean) as string[])].sort(), [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter(r => !stage || r.stage === stage)
      .filter(r => !designer || (designer === 'none' ? r.designerIds.length === 0 : r.designerIds.includes(designer)))
      .filter(r => !region || r.region === region)
      .filter(r => !line || r.serviceLine === line)
      .filter(r => !q || [r.projectNo, r.name, r.brand, r.contact, ...r.designerIds.map(id => nameOf.get(id))]
        .some(v => v?.toLowerCase().includes(q)))
      .sort((a, b) => (sortDesc ? -1 : 1) * compareProjectNo(a.projectNo, b.projectNo));
  }, [rows, stage, designer, region, line, query, sortDesc, nameOf]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const from = filtered.length ? (currentPage - 1) * pageSize + 1 : 0;
  const to = Math.min(currentPage * pageSize, filtered.length);
  useEffect(() => { setPage(1); }, [stage, designer, region, line, query, pageSize]);

  return (
    <>
      {notReady && <InlineNotice tone="info" className="mb-[18px]">{notReady}</InlineNotice>}

      {/* Stage cards — the ClickUp Design list's statuses; click one to show only those. */}
      <div className="mb-[18px] grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {DESIGN_STAGES.map(k => {
          const tone = DESIGN_STAGE_TONE[k];
          const on = stage === k;
          const Icon = DESIGN_STAGE_ICON[k];
          return (
            <button
              key={k} type="button" aria-pressed={on} onClick={() => setStage(on ? '' : k)}
              className={cn(
                'flex cursor-pointer flex-col gap-2 rounded-[8px] border-0 px-4 pb-4 pt-2.5 text-left transition-[box-shadow,filter] focus-visible:outline-2 focus-visible:outline-offset-2',
                on ? 'shadow-[0_0_0_2px_currentColor]' : 'hover:brightness-[0.97]',
              )}
              style={{ background: tone.bg, color: tone.fg }}
            >
              <span className="text-[12px] font-medium uppercase leading-[1.5] tracking-[-0.264px]">{DESIGN_STAGE_LABEL[k]}</span>
              <span className="flex items-center gap-1">
                <span className="text-[32px] font-semibold leading-[26px] tracking-[0.64px]">{counts[k]}</span>
                <Icon aria-hidden className="size-6" strokeWidth={1.75} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className={cn(CONTROL, 'w-[330px] max-w-full gap-2.5 font-normal')}>
            <Search aria-hidden className="text-ui-text-secondary" />
            <input
              value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Search number, store, brand, designer…" aria-label="Search designs"
              className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-ui-body outline-none placeholder:text-ui-text-secondary"
            />
          </label>
          <div className={cn(CONTROL, 'cursor-pointer')} onClick={openChipSelect}>
            <UserRoundPen aria-hidden />
            <span>Designer:</span>
            <FilterSelect
              aria-label="Filter by designer" value={designer} onValueChange={v => setDesigner(v ?? '')}
              options={[{ value: '', label: 'Anyone' }, { value: 'none', label: 'Not assigned' }, ...designersInUse.map(id => ({ value: id, label: nameOf.get(id)! }))]}
              className={CHIP_SELECT} popupClassName="min-w-[200px]"
            />
          </div>
          <div className={cn(CONTROL, 'cursor-pointer')} onClick={openChipSelect}>
            <MapPin aria-hidden />
            <span>Region:</span>
            <FilterSelect
              aria-label="Filter by region" value={region} onValueChange={v => setRegion(v ?? '')}
              options={[{ value: '', label: 'All regions' }, ...regions.map(r => ({ value: r, label: REGION_SHORT[r] ?? r }))]}
              className={CHIP_SELECT} popupClassName="min-w-[160px]"
            />
          </div>
          <div className={cn(CONTROL, 'cursor-pointer')} onClick={openChipSelect}>
            <Layers aria-hidden />
            <span>Line:</span>
            <FilterSelect
              aria-label="Filter by service line" value={line} onValueChange={v => setLine(v ?? '')}
              options={[{ value: '', label: 'All lines' }, ...Object.entries(SERVICE_LINE_SHORT).map(([value, label]) => ({ value, label }))]}
              className={CHIP_SELECT} popupClassName="min-w-[200px]"
            />
          </div>
          {(stage || designer || region || line || query) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setStage(''); setDesigner(''); setRegion(''); setLine(''); setQuery(''); }}>Clear</button>
          )}
        </div>
        {canEdit && (
          <Button onClick={() => setCreating(true)}><Plus /> New design</Button>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="card">
          <EmptyState icon={<Palette />} title="No designs yet" description="Every project shows here with its design; designs that start before the deal closes are added with New design." />
        </div>
      ) : (
        <div className="overflow-hidden rounded-[6px] border border-ui-divider bg-ui-page-bg">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse">
              <thead>
                <tr className="border-b border-ui-divider bg-ui-surface">
                  <th className={cn(TH_CLS, 'w-[150px] pl-4')}>
                    <button
                      onClick={() => setSortDesc(d => !d)}
                      className="inline-flex cursor-pointer items-center gap-0.5 border-0 bg-transparent p-0 font-[inherit] text-[inherit]"
                      aria-label={`Sort by project no, ${sortDesc ? 'descending' : 'ascending'}`}
                    >
                      Project #
                      {sortDesc ? <ArrowDown aria-hidden className="size-3" /> : <ArrowUp aria-hidden className="size-3" />}
                    </button>
                  </th>
                  <th className={cn(TH_CLS, 'min-w-[240px]')}>Project</th>
                  <th className={cn(TH_CLS, 'w-[80px]')}>Region</th>
                  <th className={cn(TH_CLS, 'w-[170px]')}>Type</th>
                  <th className={cn(TH_CLS, 'w-[200px]')}>Designers</th>
                  <th className={cn(TH_CLS, 'w-[180px]')}>Stage</th>
                  <th className={cn(TH_CLS, 'w-[140px]')}>In stage since</th>
                  <th className={cn(TH_CLS, 'w-[170px]')}>To do · status</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-12 text-center text-[13px] text-ui-text-secondary">No designs match your filters.</td></tr>
                )}
                {pageRows.map(r => {
                  const tone = DESIGN_STAGE_TONE[r.stage];
                  const Icon = DESIGN_STAGE_ICON[r.stage];
                  const muted = { color: `color-mix(in srgb, ${tone.fg} 65%, transparent)` };
                  const names = r.designerIds.map(id => nameOf.get(id)).filter(Boolean) as string[];
                  return (
                    <tr
                      key={r.key} onClick={() => router.push(`/design/${encodeURIComponent(r.key)}`)}
                      className="h-[49px] cursor-pointer border-b border-ui-divider last:border-b-0 hover:brightness-[0.97]"
                      style={{ background: tone.bg, color: tone.fg }}
                    >
                      <td className="py-2 pl-4 pr-2">
                        <span className="inline-flex h-8 items-center justify-center whitespace-nowrap rounded-[4px] px-4 text-[16px] font-medium leading-4" style={{ background: tone.fg, color: tone.bg }}>
                          {r.projectNo}
                        </span>
                      </td>
                      <td className="max-w-0 py-2 pr-2">
                        <div className="flex min-w-0 flex-col leading-[1.4]">
                          <span className="truncate text-[13px] font-semibold">{r.brand ?? r.name ?? '—'}</span>
                          {r.brand && r.name && <span className="truncate text-[10px]">{r.name}</span>}
                          {!r.projectId && <span className="truncate text-[10px] font-medium" style={muted}>Pre-sale design · no project yet</span>}
                          {!r.folderPath && <span className="truncate text-[10px] font-medium" style={muted}>No folder on the Design server</span>}
                        </div>
                      </td>
                      <td className="px-2">
                        {r.region ? (
                          <span className="inline-flex h-[21px] min-w-[43px] items-center justify-center whitespace-nowrap rounded-[2px] px-2 text-[16px] font-medium leading-4 text-white" style={{ background: REGION_COLOR[r.region] ?? 'var(--color-secondary-700)' }}>
                            {REGION_SHORT[r.region] ?? r.region}
                          </span>
                        ) : <span style={muted}>—</span>}
                      </td>
                      <td className="px-2 py-2 text-[12px] font-medium">
                        {r.projectType || r.storeType || r.serviceLine || r.types.length ? (
                          <span className="flex flex-col leading-tight">
                            <span className="truncate">{r.projectType ?? (r.serviceLine ? SERVICE_LINE_SHORT[r.serviceLine] : r.types.slice(0, 2).join(', '))}</span>
                            {(r.storeType || (r.projectType && r.serviceLine)) && <span className="truncate text-[10px] font-normal" style={muted}>{[r.projectType && r.serviceLine ? SERVICE_LINE_SHORT[r.serviceLine] : null, r.storeType].filter(Boolean).join(' · ')}</span>}
                          </span>
                        ) : <span style={muted}>—</span>}
                      </td>
                      <td className="pr-2 text-[13px] font-medium">
                        {names.length ? (
                          <span className="block truncate" title={names.join(', ')}>
                            {names[0]}{names.length > 1 && <span style={muted}> +{names.length - 1}</span>}
                          </span>
                        ) : <span style={muted}>Not assigned</span>}
                      </td>
                      <td className="pr-2">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-medium leading-4">
                          <Icon aria-hidden className="size-3.5 shrink-0" />
                          {DESIGN_STAGE_LABEL[r.stage]}
                        </span>
                      </td>
                      <td className="px-2.5 text-[13px] font-medium">
                        {r.stageSince ? (
                          <span className="flex flex-col leading-tight">
                            <span className="flex items-center gap-[5px] whitespace-nowrap"><Calendar aria-hidden className="size-3.5 shrink-0" />{formatDate(r.stageSince)}</span>
                            <span className="text-[10px] font-normal" style={muted}>{daysSince(r.stageSince, today)} days</span>
                          </span>
                        ) : <span style={muted}>—</span>}
                      </td>
                      <td className="px-2.5 text-[12px] font-medium">
                        {r.todo || r.designStatus ? (
                          <span className="flex flex-col leading-tight">
                            <span className="truncate">{r.todo ?? '—'}</span>
                            {r.designStatus && <span className="truncate text-[10px] font-normal" style={muted}>{r.designStatus}</span>}
                          </span>
                        ) : <span style={muted}>—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ui-divider px-4 py-[15px]">
            <span className="text-[12px] leading-[1.4] text-ui-text-secondary">
              Showing {from}–{to} of {filtered.length} design{filtered.length !== 1 ? 's' : ''}
            </span>
            <div className="flex items-center gap-3 text-[12px] leading-[1.4] text-ui-body">
              <FilterSelect
                aria-label="Designs per page" value={String(pageSize)}
                onValueChange={v => { if (v) setPageSize(Number(v)); }}
                options={PAGE_SIZES.map(n => ({ value: String(n), label: `${n} per page` }))}
                className={cn(CHIP_SELECT, 'text-[12px] text-ui-body dark:text-ui-body [&_svg]:size-3')}
              />
              <button className={PAGE_BTN} disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
              <span>{currentPage} / {totalPages}</span>
              <button className={PAGE_BTN} disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Next</button>
            </div>
          </div>
        </div>
      )}

      {scannedAt && (
        <p className="mt-3 text-[11px] text-ui-text-secondary">
          Design server folders as of {formatDate(scannedAt)} — Settings → Dropbox Matching scans them again.
        </p>
      )}

      {creating && (
        <DesignCardView row={null} people={people} canEdit={canEdit} today={today} onClose={() => setCreating(false)} />
      )}
    </>
  );
}
