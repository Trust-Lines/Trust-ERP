'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowUpRight, PackageCheck, SplitSquareHorizontal, Truck, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmModal, Modal, ModalClose, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import { typeLabel, type TrustItem } from '@/lib/trust/board';
import { isoDateToDMY as fmtDate } from '@/lib/formatters';
import type { BoardCardItem, BoardSection } from './BranchBoard';
import { DateInput } from '@/components/ui/date-input';

// Dashboard card → Partial shipped (board_partial_shipments, migration 181). Part of a project
// leaves before the rest: pick the rows that shipped. They get their own card (Partial Shipped →
// Ready For Installation when they arrive); the rest stay on this card. When the rest arrives the
// two are joined: one card in Ready For Installation.

/** Steps where part of a project can ship: every step but Clients Opportunity. */
const SHIP_FROM = new Set(['finalization', 'technical', 'to_production', 'in_production', 'shipped', 'ready', 'installation', 'completed']);
const LAYER = 'z-[10002]';
const today = () => new Date().toISOString().slice(0, 10);
const statusWords = (s: string | null) => (s ? (typeLabel(s) ?? s).replace(/\b\w+/g, w => w.charAt(0) + w.slice(1).toLowerCase()) : '—');

async function send(method: 'POST' | 'PATCH', body: Record<string, unknown>): Promise<boolean> {
  const res = await fetch('/api/tlines-dashboard/partial-ship', {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => null);
  const b = res ? await res.json().catch(() => null) : null;
  if (!res?.ok) { toast.error(b?.error ?? 'Could not save'); return false; }
  return true;
}

/** The strip in the card pop-up: what was shipped, where the other part is, and the actions. */
export function PartialShipBar({ item, section, canEdit, onOpenTwin, onDone }: {
  item: BoardCardItem; section: BoardSection; canEdit: boolean;
  onOpenTwin?: (id: string) => void; onDone: () => void;
}) {
  const router = useRouter();
  const [picking, setPicking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [arrived, setArrived] = React.useState(today());
  const p = item.partial;
  const run = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try { if (await send('PATCH', body)) { toast.success(done); onDone(); router.refresh(); } } finally { setBusy(false); }
  };
  const no = item.projectNo ? `#${item.projectNo}` : 'This project';

  if (!p) {
    const rows = (item.trustItems ?? []).filter(i => !!i.key);
    if (!canEdit || !item.projectNo || !SHIP_FROM.has(section.key) || rows.length < 2) return null;
    return (
      <>
        <button type="button" onClick={() => setPicking(true)}
          className="flex h-8 w-fit items-center gap-1.5 rounded-[6px] border border-solid border-ui-input-border bg-ui-surface-elevated px-3 text-[13px] font-medium text-ui-body hover:bg-ui-hover-bg">
          <Truck size={14} aria-hidden /> Partial shipped…
        </button>
        <PickRows open={picking} item={item} rows={rows} onClose={() => setPicking(false)} onSaved={() => { setPicking(false); onDone(); router.refresh(); }} />
      </>
    );
  }

  const twin = p.twinStageLabel ?? 'not on your board';
  return (
    <div className="flex flex-col gap-2 rounded-[8px] border border-dashed px-3 py-2 text-[13px]" style={{ borderColor: 'var(--board-partial-shipped-fg)', background: 'var(--board-partial-shipped-bg)', color: 'var(--board-partial-shipped-fg)' }}>
      <p className="m-0 flex flex-wrap items-center gap-1.5">
        <SplitSquareHorizontal size={14} aria-hidden />
        {p.role === 'part'
          ? <span><b>Part of {no}</b>, shipped {fmtDate(p.shippedOn)}{p.arrivedOn ? `, arrived ${fmtDate(p.arrivedOn)}` : ''}. The rest of the project: <b>{twin}</b>.</span>
          : <span><b>Part of {no} shipped</b> on {fmtDate(p.shippedOn)} — that part is in <b>{twin}</b>. This card has the rest; when it ships too, it joins that card by itself.</span>}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {onOpenTwin && (
          <button type="button" onClick={() => onOpenTwin(p.twinId)}
            className="flex h-7 items-center gap-1 rounded-[6px] border border-current bg-transparent px-2.5 text-[12px] font-semibold hover:brightness-110">
            {p.role === 'part' ? 'Open the rest' : 'Open the shipped part'} <ArrowUpRight size={12} aria-hidden />
          </button>
        )}
        {canEdit && p.role === 'part' && !p.arrivedOn && (
          <span className="flex items-center gap-1.5">
            <DateInput type="date" aria-label="Arrived on" value={arrived} min={p.shippedOn} max={today()} onChange={e => setArrived(e.target.value)}
              className="h-7 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2 text-[12px] text-ui-heading" />
            <Button size="sm" loading={busy} onClick={() => void run({ id: p.shipmentId, action: 'arrived', date: arrived }, `${no}: the shipped part is Ready For Installation`)}>
              <PackageCheck /> Arrived
            </Button>
          </span>
        )}
        {canEdit && (
          <ConfirmModal layerClassName={LAYER}
            trigger={<button type="button" disabled={busy} className="flex h-7 items-center gap-1 rounded-[6px] border-0 bg-transparent px-1.5 text-[12px] font-medium underline-offset-2 hover:underline disabled:opacity-50"><Undo2 size={12} aria-hidden /> Undo partial shipment</button>}
            title="Undo the partial shipment?" confirmLabel="Undo"
            description="The shipped rows go back on the project’s card, as if nothing had shipped separately. The record is kept."
            onConfirm={() => run({ id: p.shipmentId, action: 'cancel' }, `${no}: partial shipment undone`)} />
        )}
      </div>
    </div>
  );
}

function PickRows({ open, item, rows, onClose, onSaved }: {
  open: boolean; item: BoardCardItem; rows: TrustItem[]; onClose: () => void; onSaved: () => void;
}) {
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [date, setDate] = React.useState(today());
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setPicked(new Set()); setDate(today()); } }, [open]);
  // PF codes come with the list when it opens (T-Lines PMs see them here only, not in the board's data).
  const [pf, setPf] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (!open || !item.projectNo) return;
    let live = true;
    void fetch(`/api/tlines-dashboard/partial-ship?projectNo=${encodeURIComponent(item.projectNo)}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).then(b => { if (live && b?.pfCodes) setPf(b.pfCodes); }).catch(() => {});
    return () => { live = false; };
  }, [open, item.projectNo]);
  const pfOf = (r: TrustItem) => r.pfCode ?? (r.key ? pf[r.key] : undefined) ?? null;
  const flip = (k: string) => setPicked(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const all = picked.size === rows.length;
  const showPf = rows.some(r => !!pfOf(r));
  const save = async () => {
    setBusy(true);
    try {
      if (await send('POST', { projectNo: item.projectNo, items: [...picked], shippedOn: date })) {
        toast.success(`#${item.projectNo}: ${picked.size} row${picked.size === 1 ? '' : 's'} in Partial Shipped`);
        onSaved();
      }
    } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent size="lg" layerClassName={LAYER}
        title={`Partial shipped — #${item.projectNo}`}
        description="Tick the rows that left. They get their own card in Partial Shipped; the rest stay where they are."
        footer={<>
          {all && <span className="mr-auto text-[12px]" style={{ color: 'var(--status-t10-fg)' }}>Every row is ticked — that is the whole project shipping, not a part.</span>}
          <ModalClose render={<Button variant="secondary" className={modalSecondaryButtonClass} />}>Cancel</ModalClose>
          <Button onClick={() => void save()} loading={busy} disabled={picked.size === 0 || all}>Mark {picked.size || ''} shipped</Button>
        </>}>
        <div className="flex flex-col gap-3">
          <label className="flex w-fit items-center gap-2 text-[13px] font-medium text-ui-body">
            Shipped on
            <DateInput type="date" value={date} max={today()} onChange={e => setDate(e.target.value)}
              className="h-8 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2 text-[13px] text-ui-heading" />
          </label>
          <div className="max-h-[50vh] overflow-y-auto rounded-[8px] border border-solid border-ui-divider">
            <table className="w-full border-collapse text-[13px]">
              <thead className="sticky top-0 bg-ui-surface text-left text-[12px] text-ui-text-secondary">
                <tr><th className="w-10 px-3 py-2" /><th className="px-3 py-2 font-medium">Type</th>{showPf && <th className="px-3 py-2 font-medium">PF code</th>}<th className="px-3 py-2 font-medium">Production status</th></tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.key} className="cursor-pointer border-t border-ui-divider hover:bg-ui-hover-bg" onClick={() => flip(r.key!)}>
                    <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                      <Checkbox aria-label={`${typeLabel(r.type) ?? 'Row'} ${pfOf(r) ?? ''}`} checked={picked.has(r.key!)} onCheckedChange={() => flip(r.key!)} />
                    </td>
                    <td className="px-3 py-2 font-semibold text-ui-heading">{typeLabel(r.type) ?? '—'}</td>
                    {showPf && <td className="px-3 py-2 text-ui-body">{pfOf(r) ?? '—'}</td>}
                    <td className="px-3 py-2 text-ui-body">{statusWords(r.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
}
