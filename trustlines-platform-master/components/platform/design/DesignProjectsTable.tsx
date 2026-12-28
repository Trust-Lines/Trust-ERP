'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowDown, ArrowUp, Calendar, CircleCheck, CircleX, Hourglass, Inbox, Loader, MapPin, Palette, Plus, Search,
  Send, UserRoundPen, X, type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field } from '@/components/ui/field';
import { EmptyState } from '@/components/ui/empty-state';
import { InlineNotice } from '@/components/ui/inline-notice';
import { Select as FilterSelect } from '@/components/ui/select';
import { Modal, ModalClose, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import {
  DESIGN_PROJECT_TYPES, DESIGN_REGIONS, DESIGN_STAGES, DESIGN_STAGE_LABEL, DESIGN_STATUSES, DESIGN_TODOS,
  compareProjectNo, type DesignRow, type DesignStage,
} from '@/lib/design/designProjects';

interface Person { id: string; full_name: string }
interface Props {
  rows: DesignRow[];
  people: Person[];
  canEdit: boolean;
  notReady: string | null;
  today: string;
}

type Tone = { fg: string; bg: string };
const STAGE_TONE: Record<DesignStage, Tone> = {
  new_incoming: { fg: 'var(--process-a1-fg)', bg: 'var(--process-a1-bg)' },
  ready_to_start: { fg: 'var(--process-a2-fg)', bg: 'var(--process-a2-bg)' },
  working_on_it: { fg: 'var(--board-finalization-fg)', bg: 'var(--board-finalization-bg)' },
  waiting_client: { fg: 'var(--board-technical-fg)', bg: 'var(--board-technical-bg)' },
  deal_closed: { fg: 'var(--process-a0w-fg)', bg: 'var(--process-a0w-bg)' },
  deal_missed: { fg: 'var(--process-a0l-fg)', bg: 'var(--process-a0l-bg)' },
};
const STAGE_ICON: Record<DesignStage, LucideIcon> = {
  new_incoming: Inbox, ready_to_start: Hourglass, working_on_it: Loader,
  waiting_client: Send, deal_closed: CircleCheck, deal_missed: CircleX,
};
const REGION_COLOR: Record<string, string> = { TLINES_NE: '#4A7599', TLINES_SE: '#607D39', TLINES_NW: '#2C64BE', CVW: '#624D46' };
const REGION_SHORT: Record<string, string> = { TLINES_NE: 'NE', TLINES_SE: 'SE', TLINES_NW: 'NW', CVW: 'W' };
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

export function DesignProjectsTable({ rows, people, canEdit, notReady, today }: Props) {
  const [stage, setStage] = useState<DesignStage | ''>('');
  const [query, setQuery] = useState('');
  const [designer, setDesigner] = useState('');
  const [region, setRegion] = useState('');
  const [sortDesc, setSortDesc] = useState(true);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<DesignRow | 'new' | null>(null);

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
      .filter(r => !q || [r.projectNo, r.name, r.brand, r.contact, ...r.designerIds.map(id => nameOf.get(id))]
        .some(v => v?.toLowerCase().includes(q)))
      .sort((a, b) => (sortDesc ? -1 : 1) * compareProjectNo(a.projectNo, b.projectNo));
  }, [rows, stage, designer, region, query, sortDesc, nameOf]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const from = filtered.length ? (currentPage - 1) * pageSize + 1 : 0;
  const to = Math.min(currentPage * pageSize, filtered.length);
  useEffect(() => { setPage(1); }, [stage, designer, region, query, pageSize]);

  return (
    <>
      {notReady && <InlineNotice tone="info" className="mb-[18px]">{notReady}</InlineNotice>}

      {/* Stage cards — the ClickUp Design list's statuses; click one to show only those. */}
      <div className="mb-[18px] grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {DESIGN_STAGES.map(k => {
          const tone = STAGE_TONE[k];
          const on = stage === k;
          const Icon = STAGE_ICON[k];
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
          {(stage || designer || region || query) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setStage(''); setDesigner(''); setRegion(''); setQuery(''); }}>Clear</button>
          )}
        </div>
        {canEdit && (
          <Button onClick={() => setOpen('new')}><Plus /> New design</Button>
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
                  const tone = STAGE_TONE[r.stage];
                  const Icon = STAGE_ICON[r.stage];
                  const muted = { color: `color-mix(in srgb, ${tone.fg} 65%, transparent)` };
                  const names = r.designerIds.map(id => nameOf.get(id)).filter(Boolean) as string[];
                  return (
                    <tr
                      key={r.key} onClick={() => setOpen(r)}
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
                        {r.projectType || r.storeType || r.types.length ? (
                          <span className="flex flex-col leading-tight">
                            <span className="truncate">{r.projectType ?? r.types.slice(0, 2).join(', ')}</span>
                            {r.storeType && <span className="truncate text-[10px] font-normal" style={muted}>{r.storeType}</span>}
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

      {open && (
        <DesignDialog
          key={open === 'new' ? 'new' : open.key}
          row={open === 'new' ? null : open}
          people={people} canEdit={canEdit}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

// ─── Add / edit one design ───────────────────────────────────────────────────

const opt = (list: string[]) => [{ value: '', label: '—' }, ...list.map(v => ({ value: v, label: v }))];

function DesignDialog({ row, people, canEdit, onClose }: { row: DesignRow | null; people: Person[]; canEdit: boolean; onClose: () => void }) {
  const router = useRouter();
  const isNew = !row;
  const [projectNo, setProjectNo] = useState('');
  const [name, setName] = useState(row?.name ?? '');
  const [brand, setBrand] = useState(row?.brand ?? '');
  const [region, setRegion] = useState(row?.region ?? '');
  const [projectType, setProjectType] = useState(row?.projectType ?? '');
  const [storeType, setStoreType] = useState(row?.storeType ?? '');
  const [stage, setStage] = useState<DesignStage>(row?.stage ?? 'new_incoming');
  const [designerIds, setDesignerIds] = useState<string[]>(row?.designerIds ?? []);
  const [todo, setTodo] = useState(row?.todo ?? '');
  const [designStatus, setDesignStatus] = useState(row?.designStatus ?? '');
  const [contact, setContact] = useState(row?.contact ?? '');
  const [notes, setNotes] = useState(row?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const nameOf = new Map(people.map(p => [p.id, p.full_name]));
  const ro = !canEdit;

  async function save() {
    if (isNew && !projectNo.trim()) { toast.error('Project number is required'); return; }
    setSaving(true);
    try {
      const fields = {
        name, brand, region: region || null, project_type: projectType || null, store_type: storeType,
        stage, designer_ids: designerIds, todo: todo || null, design_status: designStatus || null, contact, notes,
      };
      const res = row?.designId
        ? await fetch(`/api/design/projects/${row.designId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) })
        : await fetch('/api/design/projects', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(row?.projectId ? { ...fields, project_id: row.projectId } : { ...fields, project_no: projectNo }),
          });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error ?? 'Could not save'); return; }
      toast.success('Design saved');
      onClose();
      router.refresh();
    } finally { setSaving(false); }
  }

  async function remove() {
    if (!row?.designId) return;
    if (!window.confirm(`Remove the design record of ${row.projectNo}?${row.projectId ? ' The project itself stays.' : ''}`)) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/design/projects/${row.designId}`, { method: 'DELETE' });
      if (!res.ok) { toast.error((await res.json().catch(() => ({}))).error ?? 'Could not remove'); return; }
      toast.success('Design removed');
      onClose();
      router.refresh();
    } finally { setSaving(false); }
  }

  return (
    <Modal open onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent
        size="lg"
        title={isNew ? 'New design' : `Design · ${row.projectNo}`}
        description={isNew
          ? 'A design that starts before the deal closes. Use the project number it was given; when a project with that number exists, the design joins it.'
          : row.projectId ? 'This project is in the system.' : 'Pre-sale design — no project in the system yet.'}
        footer={<>
          {row?.projectId && (
            <Link href={`/projects/${row.projectId}`} className="mr-auto text-[13px] font-medium text-ui-link hover:underline">Open project</Link>
          )}
          {canEdit && row?.designId && (
            <Button variant="ghost" onClick={remove} disabled={saving} className={cn(!row.projectId && 'mr-auto')}>Remove</Button>
          )}
          <ModalClose render={<Button variant="secondary" className={modalSecondaryButtonClass} />}>{canEdit ? 'Cancel' : 'Close'}</ModalClose>
          {canEdit && <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>}
        </>}
      >
        <div className="grid grid-cols-2 gap-3">
          {isNew && (
            <Field label="Project number *" variant="form">
              {id => <Input id={id} value={projectNo} onChange={e => setProjectNo(e.target.value)} placeholder="STNE 560" />}
            </Field>
          )}
          <Field label="Stage" variant="form">
            {id => <FilterSelect id={id} disabled={ro} value={stage} onValueChange={v => v && setStage(v as DesignStage)} options={DESIGN_STAGES.map(s => ({ value: s, label: DESIGN_STAGE_LABEL[s] }))} />}
          </Field>
          <Field label="Store / location" variant="form" className={isNew ? 'col-span-2' : ''}>
            {id => <Input id={id} disabled={ro} value={name} onChange={e => setName(e.target.value)} placeholder="Lafayette, E Broussard Rd, LA" />}
          </Field>
          <Field label="Brand" variant="form">
            {id => <Input id={id} disabled={ro} value={brand} onChange={e => setBrand(e.target.value)} />}
          </Field>
          <Field label="Region" variant="form">
            {id => <FilterSelect id={id} disabled={ro || !!row?.projectId} value={region} onValueChange={v => setRegion(v ?? '')} options={[{ value: '', label: '—' }, ...DESIGN_REGIONS.map(r => ({ value: r, label: REGION_SHORT[r] ?? r }))]} />}
          </Field>
          <Field label="Project type" variant="form">
            {id => <FilterSelect id={id} disabled={ro} value={projectType} onValueChange={v => setProjectType(v ?? '')} options={opt(DESIGN_PROJECT_TYPES)} />}
          </Field>
          <Field label="Store type" variant="form">
            {id => <Input id={id} disabled={ro} value={storeType} onChange={e => setStoreType(e.target.value)} placeholder="c-store, truck stop…" />}
          </Field>
          <Field label="To do" variant="form">
            {id => <FilterSelect id={id} disabled={ro} value={todo} onValueChange={v => setTodo(v ?? '')} options={opt(DESIGN_TODOS)} />}
          </Field>
          <Field label="Design status" variant="form">
            {id => <FilterSelect id={id} disabled={ro} value={designStatus} onValueChange={v => setDesignStatus(v ?? '')} options={opt(DESIGN_STATUSES)} />}
          </Field>
          <Field label="Designers" variant="form" className="col-span-2">
            {id => (
              <div className="flex flex-col gap-2">
                {designerIds.length > 0 && (
                  <span className="flex flex-wrap gap-1.5">
                    {designerIds.map(d => (
                      <span key={d} className="inline-flex h-7 items-center gap-1 rounded-[4px] bg-ui-selected-bg px-2 text-[12px] font-medium text-ui-body">
                        {nameOf.get(d) ?? 'Former user'}
                        {!ro && (
                          <button type="button" aria-label={`Remove ${nameOf.get(d) ?? 'designer'}`} onClick={() => setDesignerIds(ids => ids.filter(x => x !== d))} className="inline-flex cursor-pointer border-0 bg-transparent p-0 text-inherit">
                            <X className="size-3.5" />
                          </button>
                        )}
                      </span>
                    ))}
                  </span>
                )}
                {!ro && (
                  <FilterSelect
                    id={id} value={null} placeholder="Add a designer…"
                    onValueChange={v => { if (v) setDesignerIds(ids => ids.includes(v) ? ids : [...ids, v]); }}
                    options={people.filter(p => !designerIds.includes(p.id)).map(p => ({ value: p.id, label: p.full_name }))}
                  />
                )}
              </div>
            )}
          </Field>
          <Field label="Direct contact" variant="form" className="col-span-2">
            {id => <Textarea id={id} disabled={ro} rows={2} value={contact} onChange={e => setContact(e.target.value)} />}
          </Field>
          <Field label="Notes" variant="form" className="col-span-2">
            {id => <Textarea id={id} disabled={ro} rows={3} value={notes} onChange={e => setNotes(e.target.value)} />}
          </Field>
        </div>
      </ModalContent>
    </Modal>
  );
}
