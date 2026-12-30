'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Archive, ChevronDown, ChevronRight, Loader2, RotateCcw } from 'lucide-react';
import { Modal, ModalContent, ConfirmModal } from '@/components/ui/modal';
import { EmptyState } from '@/components/ui/empty-state';
import { isoDateToDMY as fmtDate } from '@/lib/formatters';
import type { ArchiveRow } from '@/lib/board/archive';
import { formatDayTime } from '@/lib/formatDate';

// Dashboard → Archive (board_archive, migration 175): the projects taken off the board, who
// archived them, when and why, and everything the board knew about them. Restore puts a project
// back on the board; the row stays as history.

type Row = ArchiveRow & { archived_by_name: string | null; restored_by_name: string | null };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

/** Toolbar button + the archive list. Rendered only for people with the archive switch. */
export function BoardArchiveButton() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="flex h-9 items-center gap-1.5 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-3 text-[13px] font-medium text-ui-body hover:text-ui-heading">
        <Archive size={15} aria-hidden /> Archive
      </button>
      {open && <BoardArchiveList onClose={() => setOpen(false)} />}
    </>
  );
}

function BoardArchiveList({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [rows, setRows] = React.useState<Row[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [showRestored, setShowRestored] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [restoring, setRestoring] = React.useState<Row | null>(null);

  const load = React.useCallback(async () => {
    const res = await fetch('/api/tlines-dashboard/archive').catch(() => null);
    const b = await res?.json().catch(() => null);
    if (!res?.ok) { setError(b?.error ?? 'The archive could not be loaded'); setRows([]); return; }
    setError(null);
    setRows(b.rows ?? []);
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const restore = async (r: Row) => {
    const res = await fetch(`/api/tlines-dashboard/archive/${r.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restore: true }),
    }).catch(() => null);
    const b = await res?.json().catch(() => null);
    if (!res?.ok) { toast.error(b?.error ?? 'Could not restore'); throw new Error('restore failed'); }
    toast.success(`${label(r)} is back on the board`);
    await load();
    router.refresh();
  };

  const active = (rows ?? []).filter(r => !r.restored_at);
  const restored = (rows ?? []).filter(r => r.restored_at);
  const list = showRestored ? [...active, ...restored] : active;

  return (
    <Modal open onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent size="xl" title="Archive"
        description="Projects taken off the board. Everything the board knew about them (cards, stage, PMs, tasks, installation plan, our projects, Sales deals) is kept here. Restore puts a project back on the board.">
        {rows === null ? (
          <p className="m-0 flex items-center gap-2 py-6 text-[13px] text-ui-text-secondary"><Loader2 size={15} className="animate-spin" aria-hidden /> Loading…</p>
        ) : error ? (
          <p role="alert" className="m-0 rounded-[6px] px-3 py-2 text-[13px] font-medium" style={{ background: 'var(--status-t10-bg)', color: 'var(--status-t10-fg)' }}>{error}</p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 text-[13px] text-ui-text-secondary">
              <span>{active.length} archived{restored.length ? ` · ${restored.length} restored before` : ''}</span>
              {restored.length > 0 && (
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showRestored} onChange={e => setShowRestored(e.target.checked)} /> Show restored ones too
                </label>
              )}
            </div>
            {list.length === 0 ? (
              <EmptyState icon={<Archive />} title="Nothing archived" description="Open a card on the board and press Archive to take a project off the board." />
            ) : (
              <ul className="m-0 flex max-h-[60vh] list-none flex-col gap-2 overflow-y-auto p-0">
                {list.map(r => (
                  <li key={r.id} className="rounded-[8px] border border-ui-divider bg-ui-surface">
                    <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                      <button type="button" onClick={() => setOpenId(openId === r.id ? null : r.id)} aria-expanded={openId === r.id}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left">
                        {openId === r.id ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
                        {r.project_no && <span className="rounded-[4px] bg-[var(--color-secondary-700)] px-1.5 py-0.5 text-[12px] font-semibold text-white">#{r.project_no}</span>}
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-semibold text-ui-heading">{r.title}</span>
                          {r.subtitle && <span className="block truncate text-[12px] text-ui-text-secondary">{r.subtitle}</span>}
                        </span>
                      </button>
                      <span className="text-[12px] text-ui-text-secondary">
                        Archived {fmtDate(r.archived_at.slice(0, 10))}{r.archived_by_name ? ` by ${r.archived_by_name}` : ''}
                        {r.restored_at && <> · restored {fmtDate(r.restored_at.slice(0, 10))}{r.restored_by_name ? ` by ${r.restored_by_name}` : ''}</>}
                      </span>
                      {!r.restored_at && (
                        <button type="button" onClick={() => setRestoring(r)}
                          className="flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--ui-input-border)] px-2.5 text-[12px] font-medium text-ui-body hover:text-ui-heading">
                          <RotateCcw size={14} aria-hidden /> Restore
                        </button>
                      )}
                    </div>
                    {r.reason && <p className="m-0 px-3 pb-2 pl-9 text-[13px] text-ui-body">Reason: {r.reason}</p>}
                    {openId === r.id && <ArchiveDetails id={r.id} />}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </ModalContent>
      <ConfirmModal open={!!restoring} onOpenChange={o => { if (!o) setRestoring(null); }}
        title="Put this project back on the board?" confirmLabel="Restore"
        description={restoring ? label(restoring) : undefined}
        onConfirm={async () => { if (restoring) await restore(restoring); setRestoring(null); }} />
    </Modal>
  );
}

const label = (r: { project_no: string | null; title: string }) => (r.project_no ? `#${r.project_no} ${r.title}` : r.title);

/** What was kept: a readable summary of the snapshot. */
function ArchiveDetails({ id }: { id: string }) {
  const [snap, setSnap] = React.useState<Any | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    void (async () => {
      const res = await fetch(`/api/tlines-dashboard/archive/${id}`).catch(() => null);
      const b = await res?.json().catch(() => null);
      if (!live) return;
      if (!res?.ok) setError(b?.error ?? 'Could not load the details');
      else setSnap(b.row?.snapshot ?? {});
    })();
    return () => { live = false; };
  }, [id]);
  if (error) return <p className="m-0 px-3 pb-3 pl-9 text-[13px]" style={{ color: 'var(--status-t10-fg)' }}>{error}</p>;
  if (!snap) return <p className="m-0 flex items-center gap-2 px-3 pb-3 pl-9 text-[13px] text-ui-text-secondary"><Loader2 size={14} className="animate-spin" aria-hidden /> Loading…</p>;

  const cards = (snap.cards ?? []) as Any[];
  const tasks = (snap.tasks ?? []) as Any[];
  const installs = (snap.installations ?? []) as Any[];
  const projects = (snap.projects ?? []) as Any[];
  const deals = (snap.deals ?? []) as Any[];
  const people = (snap.assignees ?? []) as Any[];
  const Line = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <div className="flex gap-2"><span className="w-[120px] shrink-0 font-medium text-ui-text-secondary">{k}</span><span className="min-w-0 text-ui-body">{children}</span></div>
  );
  return (
    <div className="flex flex-col gap-1.5 border-t border-ui-divider px-3 py-2.5 pl-9 text-[13px]">
      <Line k="Cards">{cards.length ? cards.map(c => `${c.badgeTop ?? ''} ${c.title}${c.subtitle ? ` — ${c.subtitle}` : ''}`.trim()).join(' · ') : '—'}</Line>
      <Line k="Stage">{snap.stageOverride ? `${snap.stageOverride.stage}${snap.stageOverride.note ? ` (${snap.stageOverride.note})` : ''}` : 'Board’s own'}</Line>
      <Line k="PM assignments">{people.length ? `${people.length} (${[...new Set(people.map(p => p.stage))].join(', ')})` : 'None'}</Line>
      <Line k="Tasks">{tasks.length ? tasks.map(t => `${t.title}${t.status === 'done' ? ' ✓' : ''}`).join(' · ') : 'None'}</Line>
      <Line k="Installation plan">{installs.length ? installs.map(i => `${i.project_no} ${i.project_name ?? ''} ${i.planned_start ? fmtDate(i.planned_start) : ''}`.trim()).join(' · ') : 'None'}</Line>
      <Line k="Our projects">{projects.length ? projects.map(p => `${p.code}${p.is_archived ? ' (archived)' : ''}`).join(' · ') : 'None'}</Line>
      <Line k="Sales deals">{deals.length ? deals.map(d => `${d.external_project_code ?? ''} ${d.title ?? ''} (${d.external_stage_label ?? d.stage ?? ''})`.trim()).join(' · ') : 'None'}</Line>
      <Line k="Kept on">{snap.takenAt ? formatDayTime(snap.takenAt) : '—'}</Line>
    </div>
  );
}
