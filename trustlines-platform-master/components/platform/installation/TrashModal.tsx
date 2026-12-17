'use client';

import * as React from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, ModalClose, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import { fmtDate, type Installation } from '@/lib/installations/compute';

// The installation plan's trash (migration 179): deleted rows wait here and can be restored.
export function TrashModal({ open, canEdit, onClose, onRestored }: {
  open: boolean; canEdit: boolean; onClose: () => void; onRestored: (row: Installation) => void;
}) {
  const [rows, setRows] = React.useState<Installation[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setRows(null); setError(null);
    fetch('/api/installations?trash=1').then(async r => {
      const b = await r.json().catch(() => null);
      if (!r.ok) throw new Error(b?.error ?? 'Could not load the trash');
      setRows(b.rows as Installation[]);
    }).catch(e => setError(e instanceof Error ? e.message : 'Could not load the trash'));
  }, [open]);

  const restore = async (r: Installation) => {
    setBusy(r.id);
    try {
      const res = await fetch(`/api/installations/${r.id}/restore`, { method: 'POST' });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error ?? 'Could not restore');
      setRows(rs => (rs ?? []).filter(x => x.id !== r.id));
      onRestored(b.row as Installation);
      toast.success(`${r.project_no ?? 'Row'} is back in the plan`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not restore'); }
    finally { setBusy(null); }
  };

  return (
    <Modal open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent size="lg" title="Trash" description="Rows deleted from the installation plan. Nothing here is gone for good — restore puts the row back as it was."
        footer={<ModalClose className={modalSecondaryButtonClass}>Close</ModalClose>}>
        <div className="flex max-h-[420px] flex-col overflow-y-auto rounded-[6px] border border-ui-divider">
          {error && <p className="m-0 p-3 text-[13px]" style={{ color: 'var(--status-t10-fg)' }}>{error}</p>}
          {!rows && !error && <p className="m-0 flex items-center gap-2 p-3 text-[13px] text-ui-text-secondary"><Loader2 size={14} className="animate-spin" aria-hidden /> Loading…</p>}
          {rows && rows.length === 0 && <p className="m-0 p-3 text-[13px] text-ui-text-secondary">The trash is empty.</p>}
          {rows?.map(r => (
            <div key={r.id} className="flex items-center gap-3 border-b border-ui-divider px-3 py-2 last:border-b-0">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-semibold text-ui-heading">{r.project_no} {r.project_name}</span>
                <span className="text-[11.5px] text-ui-text-secondary">
                  {[r.branch, r.status ?? 'No status', r.planned_start ? `start ${fmtDate(r.planned_start)}` : null].filter(Boolean).join(' · ')}
                  {r.deleted_at && ` · deleted ${fmtDate(r.deleted_at.slice(0, 10))}`}
                </span>
              </span>
              {canEdit && (
                <button type="button" disabled={busy === r.id} onClick={() => void restore(r)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--ui-input-border)] px-3 text-[12px] font-medium text-ui-body enabled:hover:text-ui-heading disabled:opacity-50">
                  {busy === r.id ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <RotateCcw size={13} aria-hidden />} Restore
                </button>
              )}
            </div>
          ))}
        </div>
      </ModalContent>
    </Modal>
  );
}
