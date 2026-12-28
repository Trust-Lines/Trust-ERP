'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, Calendar, FolderOpen, Loader2, MapPin, Pencil, Plus, Shapes, Store, Trash2, X } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { ProjectFiles } from '@/components/platform/projects/ProjectFiles';
import { DESIGN_FOLDER_TABS } from '@/lib/design/serverFolders';
import { approvalForFolder, DESIGN_APPROVALS_ENABLED, type DesignApprovalItem } from '@/lib/design/approvals';
import { ApprovalBar, ApprovalTabMark, useDesignApprovals } from '@/components/platform/design/DesignApprovals';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { ConfirmModal, ModalPanel } from '@/components/ui/modal';
import {
  DESIGN_PROJECT_TYPES, DESIGN_REGIONS, DESIGN_STAGES, DESIGN_STAGE_LABEL, DESIGN_STATUSES, DESIGN_TODOS,
  FOLDER_STATE_LABEL, SERVICE_LINE_SHORT, type DesignRow, type DesignStage,
} from '@/lib/design/designProjects';
import { DESIGN_STAGE_ICON, DESIGN_STAGE_TONE, REGION_SHORT } from '@/components/platform/design/designTones';

// Design → Projects card. Same pop-up as the dashboard card (BoardItemView, Figma "General Manager"):
// large panel, number badge in the stage colour, stage strip, fact tiles, panels.

const HEADING = 'text-[var(--color-secondary-700)] dark:text-secondary-50';
const ACTION = `flex h-9 items-center gap-2 rounded-[6px] border border-solid border-ui-divider bg-ui-surface-elevated px-4 text-[13px] font-semibold no-underline hover:bg-ui-hover-bg disabled:opacity-50 ${HEADING}`;
const PRIMARY = 'flex h-9 items-center gap-2 rounded-[6px] border-0 bg-[var(--color-secondary-700)] px-4 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-50 dark:bg-primary-50 dark:text-primary-950';

interface Person { id: string; full_name: string }
type Draft = {
  name: string; brand: string; region: string; project_type: string; store_type: string;
  todo: string; design_status: string; contact: string; notes: string;
};

const draftOf = (r: DesignRow | null): Draft => ({
  name: r?.name ?? '', brand: r?.brand ?? '', region: r?.region ?? '', project_type: r?.projectType ?? '',
  store_type: r?.storeType ?? '', todo: r?.todo ?? '', design_status: r?.designStatus ?? '', contact: r?.contact ?? '', notes: r?.notes ?? '',
});
const opt = (list: string[]) => [{ value: '', label: '—' }, ...list.map(v => ({ value: v, label: v }))];

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function DesignCardView({ row, people, canEdit, today, onClose, asPage = false, canApprove = {} }: {
  row: DesignRow | null; people: Person[]; canEdit: boolean; today: string; onClose: () => void;
  /** The design's own page (/design/<key>): no pop-up, tabs for the Design-server folders. */
  asPage?: boolean;
  /** Which approval boxes this person may tick (Roles → Signatures → Design · … approval). */
  canApprove?: Partial<Record<DesignApprovalItem, boolean>>;
}) {
  const [tab, setTab] = useState<string>('overview');
  const approvals = useDesignApprovals(row?.key ?? '', DESIGN_APPROVALS_ENABLED && asPage && !!row?.folderPath);
  const router = useRouter();
  const isNew = !row;
  const [designId, setDesignId] = useState(row?.designId ?? null);
  const [stage, setStage] = useState<DesignStage>(row?.stage ?? 'new_incoming');
  const [stageSince, setStageSince] = useState(row?.stageSince ?? null);
  const [designerIds, setDesignerIds] = useState<string[]>(row?.designerIds ?? []);
  const [saved, setSaved] = useState<Draft>(draftOf(row));
  const [draft, setDraft] = useState<Draft>(draftOf(row));
  const [editing, setEditing] = useState(isNew);
  const [projectNo, setProjectNo] = useState('');
  const [busy, setBusy] = useState(false);
  const nameOf = new Map(people.map(p => [p.id, p.full_name]));
  const tone = DESIGN_STAGE_TONE[stage];
  const set = (k: keyof Draft) => (v: string) => setDraft(d => ({ ...d, [k]: v }));

  /** Save fields: PATCH the design, or start it (a project without a design yet / a new number). */
  async function persist(fields: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    try {
      const res = designId
        ? await fetch(`/api/design/projects/${designId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) })
        : await fetch('/api/design/projects', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(row?.projectId
              ? { stage, designer_ids: designerIds, ...fields, project_id: row.projectId }
              : { stage, designer_ids: designerIds, ...fields, project_no: projectNo }),
          });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error ?? 'Could not save'); return false; }
      if (j.design) { setDesignId(j.design.id); setStageSince(j.design.stage_changed_at ?? null); }
      router.refresh();
      return true;
    } finally { setBusy(false); }
  }

  async function changeStage(s: DesignStage) {
    if (!canEdit || s === stage || busy || isNew) { if (isNew) setStage(s); return; }
    const prev = stage;
    setStage(s);
    if (!(await persist({ stage: s }))) setStage(prev);
  }

  async function changeDesigners(ids: string[]) {
    if (isNew) { setDesignerIds(ids); return; }
    const prev = designerIds;
    setDesignerIds(ids);
    if (!(await persist({ designer_ids: ids }))) setDesignerIds(prev);
  }

  async function saveDetails() {
    if (isNew && !projectNo.trim()) { toast.error('Project number is required'); return; }
    const fields = { ...draft, region: draft.region || null, project_type: draft.project_type || null, todo: draft.todo || null, design_status: draft.design_status || null };
    if (!(await persist(fields))) return;
    if (isNew) { toast.success(`Design ${projectNo.trim()} added`); onClose(); return; }
    setSaved(draft);
    setEditing(false);
    toast.success('Saved');
  }

  async function remove() {
    if (!designId) return;
    const res = await fetch(`/api/design/projects/${designId}`, { method: 'DELETE' });
    if (!res.ok) { toast.error((await res.json().catch(() => ({}))).error ?? 'Could not remove'); throw new Error(); }
    toast.success('Design removed');
    router.refresh();
    onClose();
  }

  const title = isNew ? 'New design' : (saved.brand || saved.name || row.projectNo);
  const subtitle = isNew ? 'A design that starts before the deal closes — use the number it was given.' : (saved.brand ? saved.name : null);
  const days = stageSince ? Math.max(0, Math.floor((Date.parse(`${today}T00:00:00`) - Date.parse(`${stageSince.slice(0, 10)}T00:00:00`)) / 86400000)) : null;
  const region = row?.projectId ? row.region : saved.region;

  const heading = (
          <>
          {/* ── Heading ─────────────────────────────────────────── */}
          <div className="flex shrink-0 items-end justify-between gap-6 pr-14">
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex min-w-0 items-center gap-4">
                {!isNew && (
                  <span className="flex h-9 shrink-0 items-center rounded-[6px] px-2.5 text-[20px] font-semibold leading-none" style={{ background: tone.bg, color: tone.fg }}>
                    {row.projectNo}
                  </span>
                )}
                <h2 className={`m-0 truncate text-[28px] font-semibold leading-[1.35] ${HEADING}`}>{title}</h2>
              </div>
              <span className="inline-flex h-[22px] w-fit items-center gap-2 rounded-[4px] px-2.5 text-[12px] font-medium leading-4" style={{ background: tone.bg, color: tone.fg }}>
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: tone.fg }} aria-hidden />
                {DESIGN_STAGE_LABEL[stage]}
              </span>
              {subtitle && <p className="m-0 truncate text-[14px] leading-[1.35] text-ui-text-secondary">{subtitle}</p>}
            </div>
            {!isNew && (
              <div className="flex shrink-0 items-center gap-2">
                {row.projectId
                  ? <Link href={`/projects/${row.projectId}`} className={ACTION}>Open project <ArrowUpRight size={14} aria-hidden /></Link>
                  : <span className="text-[13px] text-ui-text-secondary">Pre-sale design · no project yet</span>}
              </div>
            )}
          </div>

          {/* ── Stage strip: the ClickUp Design list's statuses; click to move ─── */}
          <div role="radiogroup" aria-label="Design stage" className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {DESIGN_STAGES.map(s => {
              const t = DESIGN_STAGE_TONE[s];
              const Icon = DESIGN_STAGE_ICON[s];
              const on = s === stage;
              return (
                <button
                  key={s} type="button" role="radio" aria-checked={on} disabled={!canEdit || busy}
                  onClick={() => changeStage(s)}
                  className={cn(
                    'flex h-11 items-center gap-2 rounded-[6px] border border-solid px-3 text-left text-[13px] font-medium transition-[filter,box-shadow] disabled:cursor-default',
                    on ? 'shadow-[0_0_0_2px_currentColor]' : 'opacity-60 enabled:cursor-pointer enabled:hover:opacity-100',
                  )}
                  style={{ background: t.bg, color: t.fg, borderColor: on ? t.fg : 'transparent' }}
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{DESIGN_STAGE_LABEL[s]}</span>
                </button>
              );
            })}
          </div>

          </>
  );

  const overview = (
          <>
          {/* ── Fact tiles ─────────────────────────────────────── */}
          {!isNew && (
            <div className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
              <Tile icon={Calendar} label="In stage since" value={stageSince ? formatDate(stageSince) : null} sub={days != null ? `${days} day${days === 1 ? '' : 's'}` : designId ? null : 'No design record yet'} />
              <Tile icon={MapPin} label="Region" value={region ? (REGION_SHORT[region] ?? region) : null} />
              <Tile icon={Shapes} label="Project type" value={saved.project_type || null} sub={row.types.length ? row.types.join(', ') : null} />
              <Tile icon={Store} label="Store type" value={saved.store_type || null} />
            </div>
          )}
          {!isNew && (
            <p className="m-0 flex shrink-0 items-center gap-2 text-[12px] text-ui-text-secondary">
              <FolderOpen size={14} aria-hidden className="shrink-0" />
              {row.folderPath
                ? <span className="min-w-0 break-all">Design server · {row.serviceLine ? SERVICE_LINE_SHORT[row.serviceLine] : ''}{row.folderState ? ` · ${FOLDER_STATE_LABEL[row.folderState]}` : ''}{row.client ? ` · ${row.client}` : ''} — {row.folderPath.split('/').pop()}</span>
                : <span>No folder for this number on the Design server yet.</span>}
            </p>
          )}

          <div className="grid shrink-0 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            {/* ── Details ─────────────────────────────────────── */}
            <Panel
              title="Design details"
              action={canEdit && !isNew && !editing && (
                <button type="button" className={ACTION} onClick={() => { setDraft(saved); setEditing(true); }}><Pencil size={14} aria-hidden /> Edit</button>
              )}
            >
              {editing ? (
                <div className="flex flex-col gap-5 rounded-[8px] border border-solid border-ui-divider bg-ui-surface p-5">
                  <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                    {isNew && <Labeled label="Project number *">{id => <Input id={id} value={projectNo} onChange={e => setProjectNo(e.target.value)} placeholder="STNE 560" autoFocus />}</Labeled>}
                    <Labeled label="Store / location" wide={isNew}>{id => <Input id={id} value={draft.name} onChange={e => set('name')(e.target.value)} placeholder="Lafayette, E Broussard Rd, LA" />}</Labeled>
                    <Labeled label="Brand">{id => <Input id={id} value={draft.brand} onChange={e => set('brand')(e.target.value)} />}</Labeled>
                    {!row?.projectId && (
                      <Labeled label="Region">{id => <Select id={id} value={draft.region} onValueChange={v => set('region')(v ?? '')} options={[{ value: '', label: '—' }, ...DESIGN_REGIONS.map(r => ({ value: r, label: REGION_SHORT[r] ?? r }))]} />}</Labeled>
                    )}
                    <Labeled label="Project type">{id => <Select id={id} value={draft.project_type} onValueChange={v => set('project_type')(v ?? '')} options={opt(DESIGN_PROJECT_TYPES)} />}</Labeled>
                    <Labeled label="Store type">{id => <Input id={id} value={draft.store_type} onChange={e => set('store_type')(e.target.value)} placeholder="c-store, truck stop…" />}</Labeled>
                    <Labeled label="To do">{id => <Select id={id} value={draft.todo} onValueChange={v => set('todo')(v ?? '')} options={opt(DESIGN_TODOS)} />}</Labeled>
                    <Labeled label="Design status">{id => <Select id={id} value={draft.design_status} onValueChange={v => set('design_status')(v ?? '')} options={opt(DESIGN_STATUSES)} />}</Labeled>
                    <Labeled label="Direct contact" wide>{id => <Textarea id={id} rows={2} value={draft.contact} onChange={e => set('contact')(e.target.value)} />}</Labeled>
                    <Labeled label="Notes" wide>{id => <Textarea id={id} rows={4} value={draft.notes} onChange={e => set('notes')(e.target.value)} />}</Labeled>
                  </div>
                  <div className="flex items-center justify-end gap-2 border-t border-solid border-ui-divider pt-4">
                    <button type="button" className={ACTION} onClick={() => (isNew ? onClose() : setEditing(false))} disabled={busy}>Cancel</button>
                    <button type="button" className={PRIMARY} onClick={saveDetails} disabled={busy}>
                      {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}{isNew ? 'Add design' : 'Save'}
                    </button>
                  </div>
                </div>
              ) : (
                <Fields rows={[
                  ['Store / location', saved.name], ['Brand', saved.brand],
                  ['To do', saved.todo], ['Design status', saved.design_status],
                  ['Direct contact', saved.contact],
                ]} notes={saved.notes} />
              )}
            </Panel>

            {/* ── Designers ───────────────────────────────────── */}
            <Panel title="Designers">
              <div className="flex flex-col gap-3 rounded-[8px] bg-ui-surface p-5">
                {designerIds.length === 0 && <p className="m-0 text-[13px] text-ui-text-secondary">No designer yet.</p>}
                {designerIds.map(id => (
                  <div key={id} className="flex items-center gap-3">
                    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-ui-selected-bg text-[12px] font-semibold text-ui-body">
                      {(nameOf.get(id) ?? '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ui-body">{nameOf.get(id) ?? 'Former user'}</span>
                    {canEdit && (
                      <button type="button" aria-label={`Remove ${nameOf.get(id) ?? 'designer'}`} disabled={busy}
                        onClick={() => changeDesigners(designerIds.filter(x => x !== id))}
                        className="flex size-8 cursor-pointer items-center justify-center rounded-[6px] border-0 bg-transparent text-ui-text-secondary hover:bg-ui-hover-bg">
                        <X size={16} aria-hidden />
                      </button>
                    )}
                  </div>
                ))}
                {canEdit && (
                  <div className="flex items-center gap-2 border-t border-solid border-ui-divider pt-3">
                    <Plus size={14} aria-hidden className="shrink-0 text-ui-text-secondary" />
                    <Select
                      aria-label="Add a designer" value={null} placeholder="Add a designer…" disabled={busy}
                      onValueChange={v => { if (v && !designerIds.includes(v)) changeDesigners([...designerIds, v]); }}
                      options={people.filter(p => !designerIds.includes(p.id)).map(p => ({ value: p.id, label: p.full_name }))}
                      className="flex-1"
                    />
                  </div>
                )}
              </div>
              {canEdit && designId && (
                <ConfirmModal
                  tone="destructive" title={`Remove the design of ${row?.projectNo}?`}
                  description={row?.projectId ? 'Only the design record goes; the project stays.' : 'The pre-sale design leaves the list.'}
                  confirmLabel="Remove" onConfirm={remove} layerClassName="z-[10001]"
                  trigger={<button type="button" className={cn(ACTION, 'w-fit')} disabled={busy}><Trash2 size={14} aria-hidden /> Remove design</button>}
                />
              )}
            </Panel>
          </div>
          </>
  );

  if (asPage && row) {
    const tabs = [{ key: 'overview', label: 'Overview' }, ...DESIGN_FOLDER_TABS.map(t => ({ key: t.folder, label: t.label })), { key: 'all', label: 'All files' }];
    return (
      <div className="flex flex-col gap-6">
        {heading}
        <div role="tablist" aria-label="Design" className="flex flex-wrap gap-x-6 gap-y-1 border-b border-solid border-ui-divider">
          {tabs.map(t => (
            <button
              key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={cn('-mb-px cursor-pointer border-0 border-b-2 border-solid bg-transparent px-0 pb-2.5 pt-1 text-[14px]',
                tab === t.key ? cn('border-[var(--color-secondary-700)] font-semibold dark:border-ui-heading', HEADING) : 'border-transparent text-ui-text-secondary hover:text-ui-body')}
            >
              <span className="inline-flex items-center gap-1.5">{t.label}{(() => { const a = DESIGN_APPROVALS_ENABLED ? approvalForFolder(t.key) : null; return a ? <ApprovalTabMark item={a.item} data={approvals.data} /> : null; })()}</span>
            </button>
          ))}
        </div>
        {tab !== 'overview' && row.folderPath && (() => {
          const a = DESIGN_APPROVALS_ENABLED ? approvalForFolder(tab) : null;
          return a ? <ApprovalBar designKey={row.key} item={a.item} label={a.label} data={approvals.data} canApprove={!!canApprove[a.item]} onChanged={() => void approvals.reload()} /> : null;
        })()}
        {tab === 'overview' ? overview : row.folderPath ? (
          <ProjectFiles
            key={tab} apiBase={`/api/design/files/${encodeURIComponent(row.key)}`}
            initialPath={tab === 'all' ? '' : tab} rootLabel="Design folder" canWrite={canEdit} viewOnly
          />
        ) : (
          <EmptyState icon={<FolderOpen />} title="No folder on the Design server" description={`There is no design folder for ${row.projectNo} on \\\\Trust-Supply\\Design yet.`} />
        )}
      </div>
    );
  }

  return (
    <ModalPanel onOpenChange={o => { if (!o) onClose(); }} aria-label={title} layerClassName="z-[10000]" containerClassName="px-4 py-[3vh]">
      <div className="relative flex max-h-[94vh] w-[96vw] max-w-[1280px] flex-col gap-6 overflow-hidden rounded-[11px] bg-ui-page-bg p-8 shadow-04">
        <button type="button" aria-label="Close" onClick={onClose}
          className={`absolute right-6 top-6 z-10 flex size-10 items-center justify-center rounded-[6px] bg-ui-page-bg hover:bg-ui-hover-bg ${HEADING}`}>
          <X size={32} strokeWidth={1.5} aria-hidden />
        </button>
        <div className="scroll-visible -mr-4 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain pr-4">
          {heading}
          {overview}
        </div>
      </div>
    </ModalPanel>
  );
}

function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex min-h-9 items-center justify-between gap-4">
        <h3 className={`m-0 text-[18px] font-semibold leading-[1.35] ${HEADING}`}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Tile({ icon: Icon, label, value, sub }: { icon: React.ComponentType<{ size?: number; className?: string }>; label: string; value: string | null; sub?: string | null }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-[8px] border border-solid border-ui-divider bg-ui-surface px-4 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-[6px] bg-ui-page-bg text-ui-text-secondary"><Icon size={18} /></span>
      <span className="flex min-w-0 flex-col">
        <span className="text-[12px] text-ui-text-secondary">{label}</span>
        <span className="truncate text-[15px] font-semibold text-ui-body">{value ?? '—'}</span>
        {sub && <span className="truncate text-[11px] text-ui-text-secondary">{sub}</span>}
      </span>
    </div>
  );
}

function Fields({ rows, notes }: { rows: [string, string | null][]; notes: string | null }) {
  return (
    <div className="flex flex-col gap-4 rounded-[8px] bg-ui-surface p-5">
      <dl className="m-0 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-[12px] text-ui-text-secondary">{label}</dt>
            <dd className="m-0 whitespace-pre-line break-words text-[14px] font-medium text-ui-body">{value || '—'}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-0.5 border-t border-solid border-ui-divider pt-4">
        <span className="text-[12px] text-ui-text-secondary">Notes</span>
        <p className="m-0 whitespace-pre-line text-[14px] text-ui-body">{notes || '—'}</p>
      </div>
    </div>
  );
}

function Labeled({ label, wide, children }: { label: string; wide?: boolean; children: (id: string) => React.ReactNode }) {
  const id = `dc-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', wide && 'sm:col-span-2')}>
      <label htmlFor={id} className="text-[12px] font-medium text-ui-body">{label}</label>
      {children(id)}
    </div>
  );
}
