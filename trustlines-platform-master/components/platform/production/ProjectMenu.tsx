'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowDownCircle, FileText, SquareCheck, Tag, Trash2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { Select } from '@/components/platform/shared/Select';
import { Modal, ModalContent } from '@/components/ui/modal';
import { cn } from '@/lib/utils';
import { BUCKET_LABELS, TYPE_ORDER, type PProject } from '@/lib/production/boardModel';
import type { PfGroup } from './ProductionFlags';
import { CustomTypeInput, forgetKnownTypes, useKnownTypes, type AddedType } from './CustomTypeInput';
import type { ProductionAccess } from '@/lib/production/access';

// Production tracker project menu — Trust System ProjectMenu / AddToGroupModal behaviour on T-ERP
// data (/api/production/blocks/:id, /api/production/pf-groups). Opens with a right click on a
// Project # box or a project header, under that header, aligned to its left edge; it follows the
// header while the board scrolls. Esc, a click outside or a second right click closes it.

const TRUST_PRICE_LIST = 'https://trust-excel.vercel.app/price-list?projectId=';
const ITEM = 'flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-3 py-1.5 text-left text-[13px] text-ui-body hover:bg-ui-hover-bg disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ui-focus-ring';
const INPUT = 'h-8 w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2.5 text-[13px] text-ui-heading outline-none placeholder:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-ui-focus-ring';
const SEP = <div className="my-1 h-px bg-ui-divider" role="separator" />;

type Mode = null | 'name' | 'projectNo' | 'address' | 'types' | 'region';

export interface ProjectMenuProps {
  project: PProject;
  /** data-project-head value of the project's header row. */
  headKey: string;
  /** Roles page → Production Board switches. */
  access: ProductionAccess;
  groups: PfGroup[];
  onGroupsChanged: () => void;
  onSaved: () => void;
  onDelete: () => void;
  onClose: () => void;
  /** "Select": puts the project in the Half selection (the selection boxes appear). */
  onSelect?: () => void;
  /** Pick every project shown (the half strip then opens). */
  onSelectAll?: () => void;
  selected?: boolean;
}

const headOf = (headKey: string) => document.querySelector<HTMLElement>(`[data-project-head="${CSS.escape(headKey)}"]`);

/** Where the menu sits: under the header row, at its visible left edge (the shared Popover adds the 4px gap
 *  and keeps it on screen). contextElement lets it follow the header while the page or the board scrolls. */
function headAnchor(headKey: string) {
  return {
    getBoundingClientRect: () => {
      const head = headOf(headKey);
      const row = head?.getBoundingClientRect();
      if (!row) return DOMRect.fromRect();
      const btn = head!.querySelector('button')?.getBoundingClientRect();
      return DOMRect.fromRect({ x: btn?.left ?? row.left, y: row.top, width: 0, height: row.height });
    },
    contextElement: headOf(headKey) ?? undefined,
  };
}

export function ProjectMenu({ project, headKey, access, groups, onGroupsChanged, onSaved, onDelete, onClose, onSelect, onSelectAll, selected }: ProjectMenuProps) {
  const kind = project.kind ?? 'project';
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [groupOpen, setGroupOpen] = useState(false);
  const [noError, setNoError] = useState('');

  const anchor = useMemo(() => headAnchor(headKey), [headKey]);
  const [hasHead, setHasHead] = useState(() => !!headOf(headKey));

  // The header can scroll out of the board (virtualised / collapsed): then the menu closes, like before.
  useEffect(() => {
    let raf = 0;
    const check = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (headOf(headKey)) setHasHead(true); else onClose(); }); };
    window.addEventListener('scroll', check, true);
    window.addEventListener('resize', check);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', check, true); window.removeEventListener('resize', check); };
  }, [headKey, onClose]);

  async function save(body: Record<string, unknown>, ok: string, fail: string): Promise<boolean> {
    if (!project.id) return false;
    setBusy(true);
    const res = await fetch(`/api/production/blocks/${project.id}?kind=${kind}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }).catch(() => null);
    const b = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) { toast.error(b?.error ?? fail); return false; }
    toast.success(ok);
    onSaved();
    return true;
  }

  // Edit Project No: the error stays under the box (red), like the Trust System.
  const currentNo = String(project.projectNo).match(/\d+(?!.*\d)/)?.[0] ?? '';
  async function renumber(next: string): Promise<true | string> {
    if (!project.id) return 'Failed to change project number';
    setBusy(true);
    const res = await fetch(`/api/production/blocks/${project.id}?kind=project`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectNo: next }),
    }).catch(() => null);
    const b = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) return b?.error ?? 'Failed to change project number';
    toast.success(b?.pfCodesRewritten ? `Project number changed · ${b.pfCodesRewritten} PF code${b.pfCodesRewritten === 1 ? '' : 's'} updated` : 'Project number changed');
    onSaved();
    return true;
  }

  const startEdit = (m: 'name' | 'address') => { setText(m === 'name' ? project.editName ?? '' : project.editAddress ?? ''); setMode(m); };

  if (!hasHead) return null;
  const regionNow = project.bucket;
  const projectLabel = project.editName || String(project.projectNo);

  return (
    <>
      {/* Escape: first leaves an open inline editor, then closes. A click outside closes. While the
          Add to Group dialog is open it handles Escape / clicks itself. */}
      <Popover open onOpenChange={(o, details) => {
        if (o || groupOpen) return;
        if (details.reason === 'escape-key' && mode) { setMode(null); return; }
        onClose();
      }}>
      <PopoverContent data-board-popup role="menu" aria-label={`Project ${project.projectNo}`} anchor={anchor} align="start"
        backdrop={!groupOpen} onBackdropContextMenu={onClose}
        className={cn('min-w-[200px] max-w-[260px] gap-0 p-0 py-1',
          busy && 'pointer-events-none opacity-60', groupOpen && 'hidden')}
        onContextMenu={e => e.preventDefault()}>
        {/* The price list carries prices: not for roles without PF access (tlines_pm). */}
        {access.viewPf && (
          <button type="button" role="menuitem" className={cn(ITEM, 'text-[var(--color-primary-600,#2563eb)]')} disabled={!project.trustId}
            title={project.trustId ? undefined : 'This project has no Trust System record'}
            onClick={() => { window.open(`${TRUST_PRICE_LIST}${encodeURIComponent(project.trustId!)}`, '_blank', 'noopener'); onClose(); }}>
            <FileText size={14} aria-hidden /> Prepare Document
          </button>
        )}

        {access.half && onSelect && (
          <button type="button" role="menuitem" className={ITEM} onClick={() => { onSelect(); onClose(); }}>
            <SquareCheck size={14} aria-hidden /> {selected ? 'Deselect' : 'Select'}
          </button>
        )}
        {access.half && onSelectAll && (
          <button type="button" role="menuitem" className={ITEM} onClick={() => { onSelectAll(); onClose(); }}>
            <SquareCheck size={14} aria-hidden /> Select all projects
          </button>
        )}

        {(access.editProjects || (access.groups && kind === 'project')) && SEP}
        {access.editProjects && (
          <button type="button" role="menuitem" className={cn(ITEM, project.isUrgent ? 'text-success-normal' : 'text-error-normal')}
            onClick={async () => { onClose(); await save({ isUrgent: !project.isUrgent }, project.isUrgent ? 'Urgent removed' : 'Marked urgent', 'Failed to update urgent status.'); }}>
            {project.isUrgent ? <ArrowDownCircle size={14} aria-hidden /> : <TriangleAlert size={14} aria-hidden />}
            {project.isUrgent ? 'Remove Urgent' : 'Make Urgent'}
          </button>
        )}
        {access.groups && kind === 'project' && (
          <button type="button" role="menuitem" className={ITEM} onClick={() => setGroupOpen(true)}>
            <Tag size={14} aria-hidden /> {groups.length ? 'Add to Group...' : 'Create Group'}
          </button>
        )}

        {access.editProjects && (
          <>
            {SEP}
            {(['name', 'address'] as const).map(m => mode === m ? (
              <div key={m} className="flex flex-col gap-1 px-3 py-1.5">
                <input autoFocus aria-label={m === 'name' ? 'Project name' : 'Project address'} className={INPUT} value={text}
                  onChange={e => setText(e.target.value)}
                  onKeyDown={async e => {
                    if (e.key === 'Escape') { e.stopPropagation(); setMode(null); }
                    if (e.key === 'Enter' && (m === 'address' || text.trim())) {
                      if (await save({ [m]: text }, m === 'name' ? 'Name saved' : 'Address saved', 'Could not save')) onClose();
                    }
                  }} />
                <span className="text-[11px] text-ui-text-secondary">Press Enter to save</span>
              </div>
            ) : (
              <button key={m} type="button" role="menuitem" className={ITEM} onClick={() => startEdit(m)}>
                {m === 'name' ? 'Edit Name' : 'Edit Address'}
              </button>
            ))}

            {kind === 'project' && access.editProjectNo && (mode === 'projectNo' ? (
              <div className="flex flex-col gap-1 px-3 py-1.5">
                <input autoFocus aria-label="Project number" inputMode="numeric" className={INPUT} value={text}
                  aria-invalid={!!noError || undefined}
                  onChange={e => { setText(e.target.value.replace(/\D/g, '')); setNoError(''); }}
                  onKeyDown={async e => {
                    if (e.key === 'Escape') { e.stopPropagation(); setMode(null); setNoError(''); }
                    if (e.key === 'Enter' && text.trim()) {
                      if (text.trim() === currentNo) { setMode(null); return; }
                      const r = await renumber(text.trim());
                      if (r === true) onClose(); else setNoError(r);
                    }
                  }} />
                {noError
                  ? <span role="alert" className="text-[11px] text-error-normal">{noError}</span>
                  : <span className="text-[11px] text-ui-text-secondary">Press Enter to save · PF codes update too</span>}
              </div>
            ) : (
              <button type="button" role="menuitem" className={ITEM} onClick={() => { setText(currentNo); setNoError(''); setMode('projectNo'); }}>Edit Project No</button>
            ))}
            {mode === 'types'
              ? <TypesEditor project={project} busy={busy} onCancel={() => setMode(null)}
                  onSave={async (add, remove) => { if (await save({ types: { add, remove } }, 'Types saved', 'Could not save the types')) onClose(); }} />
              : <button type="button" role="menuitem" className={ITEM} onClick={() => setMode('types')}>Edit Types</button>}

            {mode === 'region' ? (
              <div className="flex flex-col gap-1 px-3 py-1.5">
                <span className="text-[12px] font-medium text-ui-heading">Move project to another region:</span>
                {BUCKET_LABELS.filter(b => b.bucket !== regionNow).map(b => (
                  <button key={b.bucket} type="button" className="h-7 cursor-pointer rounded-[4px] border border-ui-divider bg-ui-surface px-2 text-left text-[12px] text-ui-body hover:bg-ui-hover-bg"
                    onClick={async () => { if (await save({ bucket: b.bucket }, `Moved to ${b.label}`, 'Failed to update project bucket. Please try again.')) onClose(); }}>
                    {b.label}
                  </button>
                ))}
              </div>
            ) : (
              <button type="button" role="menuitem" className={ITEM} onClick={() => setMode('region')}>Move Region</button>
            )}
          </>
        )}

        {access.deleteProjects && (
          <>
            {SEP}
            <button type="button" role="menuitem" className={cn(ITEM, 'text-error-normal hover:bg-error-light')} onClick={() => { onClose(); onDelete(); }}>
              <Trash2 size={14} aria-hidden /> Delete Project
            </button>
          </>
        )}
        {groupOpen && project.id && (
          <AddToGroupModal projectId={project.id} projectLabel={projectLabel} types={typesOf(project)} groups={groups}
            onChanged={onGroupsChanged} onClose={onClose} />
        )}
      </PopoverContent>
      </Popover>
    </>
  );
}

/** The project's types in board order (standard first, then custom). */
function typesOf(project: PProject): { type: string; custom: boolean; rows: number }[] {
  const count = new Map<string, { custom: boolean; rows: number }>();
  for (const it of project.items ?? []) {
    const type = it.type ?? '';
    if (!type) continue;
    const c = count.get(type) ?? { custom: !!it.customTypeCode || !TYPE_ORDER.includes(type), rows: 0 };
    c.rows += 1;
    count.set(type, c);
  }
  return [...count.entries()].map(([type, c]) => ({ type, ...c }))
    .sort((a, b) => (TYPE_ORDER.indexOf(a.type) + 1 || 99) - (TYPE_ORDER.indexOf(b.type) + 1 || 99));
}

function TypesEditor({ project, busy, onSave, onCancel }: {
  project: PProject; busy: boolean; onCancel: () => void;
  onSave: (add: { type: string; customTypeCode?: string | null }[], remove: string[]) => void;
}) {
  const current = useMemo(() => typesOf(project), [project]);
  const known = useKnownTypes();
  const [custom, setCustom] = useState<string[]>([]);
  // New custom types' PF short codes (asked when the type is added).
  const [codes, setCodes] = useState<Record<string, string | null>>({});
  const [checked, setChecked] = useState<Set<string>>(() => new Set(current.map(t => t.type)));
  const [confirming, setConfirming] = useState(false);

  const all = [
    ...TYPE_ORDER.map(t => ({ type: t, custom: false })),
    ...current.filter(t => !TYPE_ORDER.includes(t.type)).map(t => ({ type: t.type, custom: true })),
    ...custom.map(t => ({ type: t, custom: true })),
  ];
  const removed = current.filter(t => !checked.has(t.type));
  const added = [...checked].filter(t => !current.some(c => c.type === t));
  const losing = removed.filter(t => t.rows > 0);

  function addCustom(t: AddedType) {
    const existing = all.find(x => x.type.toLowerCase() === t.type.toLowerCase());
    if (!existing) { setCustom(c => [...c, t.type]); setCodes(c => ({ ...c, [t.type]: t.customTypeCode })); }
    setChecked(s => new Set(s).add(existing?.type ?? t.type));
  }

  return (
    <div className="flex flex-col gap-1.5 px-3 py-1.5" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }}>
      <span className="text-[12px] font-medium text-ui-heading">Select project types:</span>
      {all.map(t => (
        <label key={t.type} className="flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
          <Checkbox checked={checked.has(t.type)} onCheckedChange={on => {
            setConfirming(false);
            setChecked(s => { const n = new Set(s); if (on) n.add(t.type); else n.delete(t.type); return n; });
          }} />
          {t.type}{t.custom && <span className="text-[11px] text-ui-text-secondary">(custom)</span>}
        </label>
      ))}
      <CustomTypeInput known={known} taken={all.filter(t => checked.has(t.type)).map(t => t.type)} onAdd={addCustom} />
      {confirming && losing.length > 0 && (
        <p className="m-0 rounded-[4px] bg-error-light px-2 py-1.5 text-[12px] text-error-normal">
          {losing.map(t => `${t.type}: ${t.rows} row${t.rows > 1 ? 's' : ''}`).join(', ')} will go to the trash (restorable). Click again to confirm.
        </p>
      )}
      <Button size="sm" disabled={busy || checked.size === 0 || (!removed.length && !added.length)}
        onClick={() => {
          if (losing.length && !confirming) { setConfirming(true); return; }
          forgetKnownTypes();
          onSave(added.map(type => ({ type, customTypeCode: codes[type] ?? null })), removed.map(t => t.type));
        }}>
        {busy ? 'Saving...' : confirming && losing.length ? 'Confirm & Save Types' : 'Save Types'}
      </Button>
      {checked.size === 0 && <span className="text-[11px] text-ui-text-secondary">Keep at least one type.</span>}
    </div>
  );
}

/** "Add to Group": project + type into a PF group at a rank. Stays open for several types. */
function AddToGroupModal({ projectId, projectLabel, types, groups, onChanged, onClose }: {
  projectId: string; projectLabel: string; types: { type: string }[]; groups: PfGroup[];
  onChanged: () => void; onClose: () => void;
}) {
  const [type, setType] = useState(types[0]?.type ?? '');
  const [groupId, setGroupId] = useState<string>(groups[0]?.id ?? 'new');
  const group = groups.find(g => g.id === groupId);
  const maxRank = group ? Math.max(0, ...group.members.map(m => m.rank)) : 0;
  const ranks = group ? [...new Set(group.members.map(m => m.rank))].sort((a, b) => a - b) : [];
  const [rank, setRank] = useState(maxRank + 1);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');

  useEffect(() => { setRank(maxRank + 1); }, [groupId, maxRank]);
  const already = !!group?.members.some(m => m.projectId === projectId && m.type === type);

  async function add() {
    setBusy(true); setError('');
    const res = await fetch('/api/production/pf-groups', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(group ? { projectId, type, groupId: group.id, rank } : { projectId, type }),
    }).catch(() => null);
    const b = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) { setError(b?.error ?? 'Could not add it to the group'); return; }
    // A new group becomes the target for the next types.
    if (!group && b?.member?.group_id) setGroupId(b.member.group_id);
    const nextAdded = new Set(added).add(type);
    setAdded(nextAdded);
    setFlash(`${type} added`);
    setTimeout(() => setFlash(''), 1500);
    const next = types.find(t => !nextAdded.has(t.type));
    if (next) setType(next.type);
    onChanged();
  }

  const SELECT = 'h-9 w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2 text-[13px] text-ui-heading';
  return (
    <Modal open onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent size="sm" title="Add to Group" description={projectLabel}>
        <div className="flex flex-col gap-3">
          {types.length === 0 ? (
            <p className="m-0 text-[13px] text-ui-text-secondary">This project has no items yet.</p>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-[12px] font-medium text-ui-heading">Type
                <Select className={SELECT} value={type} onChange={e => setType(e.target.value)}>
                  {types.map(t => <option key={t.type} value={t.type}>{t.type}{added.has(t.type) ? ' (already added)' : ''}</option>)}
                </Select>
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-medium text-ui-heading">Group
                <Select className={SELECT} value={groupId} onChange={e => setGroupId(e.target.value)}>
                  <option value="new">+ Create New Group</option>
                  {groups.map(g => <option key={g.id} value={g.id}>Group {g.number}</option>)}
                </Select>
              </label>
              {group && (
                <label className="flex flex-col gap-1 text-[12px] font-medium text-ui-heading">Rank
                  <Select className={SELECT} value={rank} onChange={e => setRank(Number(e.target.value))}>
                    {ranks.map(r => <option key={r} value={r}>Rank {r}</option>)}
                    <option value={maxRank + 1}>+ New rank ({maxRank + 1})</option>
                  </Select>
                </label>
              )}
              {already && <p className="m-0 text-[12px] text-error-normal">This type is already in that group.</p>}
              {error && <p className="m-0 text-[12px] text-error-normal">{error}</p>}
              {flash && <p className="m-0 text-[12px] text-success-normal">{flash}</p>}
              <Button disabled={busy || already || !type} onClick={() => void add()}>{busy ? 'Adding…' : 'Add'}</Button>
            </>
          )}
        </div>
      </ModalContent>
    </Modal>
  );
}
