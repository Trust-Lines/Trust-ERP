'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { BellRing } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal, ModalContent } from '@/components/ui/modal';
import { AddToBoardDialog } from '@/components/platform/dashboard/AddToBoardDialog';
import { PROMPT_STAGE_LABEL } from '@/lib/board/placements';

// Dashboard heading, next to Print: an alarm button with the number of deals that moved to READY TO
// START or DEAL CLOSED on the CRM Board (migration 197 stamps opportunities.board_prompt_at) and nobody
// decided on yet. It opens the list, sorted: Deal closed first, then Ready to start; by branch, then
// code. Each deal: "Add to board" (its own card) or "Not on the board". Only for the people who may add
// them (Roles → "Add deals to the T-Lines board", or a Coordinator): the API answers 403 to everyone
// else and the button stays hidden. Hidden too when nothing is waiting.

interface PromptDeal { id: string; title: string | null; brand: string | null; external_project_code: string | null; stage: string; region: string | null }

const STAGE_ORDER: Record<string, number> = { closed_won: 0, sales_accepted: 1 };
const branch = (r: string | null) => r?.replace('TLINES_', '') ?? '—';

/** Deal closed first, then Ready to start; then by branch, then by code. Pure. */
export function sortPrompts<D extends PromptDeal>(deals: D[]): D[] {
  return [...deals].sort((a, b) => (STAGE_ORDER[a.stage] ?? 9) - (STAGE_ORDER[b.stage] ?? 9)
    || branch(a.region).localeCompare(branch(b.region))
    || Number(!a.external_project_code) - Number(!b.external_project_code)
    || (a.external_project_code ?? '').localeCompare(b.external_project_code ?? '', undefined, { numeric: true }));
}

export function WonDealPrompts() {
  const router = useRouter();
  const [deals, setDeals] = React.useState<PromptDeal[]>([]);
  const [open, setOpen] = React.useState(false);
  const [adding, setAdding] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);

  // A deal moved on the CRM Board in another tab: look again when this one gets focus.
  React.useEffect(() => {
    const again = () => setTick(t => t + 1);
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    fetch('/api/board-placements?prompts=1')
      .then(r => (r.ok ? r.json() : null))
      .then(b => { if (!cancelled && b) setDeals(sortPrompts(b.deals ?? [])); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [tick]);

  const done = () => { setTick(t => t + 1); router.refresh(); };

  async function dismiss(d: PromptDeal) {
    setBusy(d.id);
    const res = await fetch('/api/board-placements', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'opportunity', id: d.id, action: 'dismiss' }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) { toast.error('Could not save'); return; }
    toast.success(`${d.external_project_code || d.brand || 'Deal'} stays off the board — add it later from the deal on the CRM Board`);
    setDeals(list => list.filter(x => x.id !== d.id));
  }

  if (!deals.length) return null;
  const n = deals.length;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        title={`${n} deal${n === 1 ? '' : 's'} moved to Ready to start / Deal closed — put ${n === 1 ? 'it' : 'them'} on the board?`}
        className="relative flex h-9 items-center gap-1.5 rounded-[6px] border border-solid px-3 text-[13px] font-semibold hover:brightness-95"
        style={{ borderColor: 'var(--status-t7-fg)', background: 'var(--status-t7-bg)', color: 'var(--status-t7-fg)' }}>
        <BellRing size={15} aria-hidden className="motion-safe:animate-pulse" />
        New won deals
        <span className="grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] leading-5"
          style={{ background: 'var(--status-t7-fg)', color: 'var(--status-t7-bg)' }}>{n}</span>
      </button>

      <Modal open={open} onOpenChange={setOpen}>
        <ModalContent size="xl" title="New won deals — put them on the T-Lines board?"
          description="Deals that moved to Deal closed or Ready to start on the CRM Board. Add each to the board as its own card, or keep it off. Deal closed first, then by branch.">
          <div className="overflow-auto rounded-[8px] border border-ui-divider">
            <table className="w-full border-separate border-spacing-0 text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-ui-text-secondary">
                  {['Project#', 'Deal', 'Stage', 'Branch', ''].map(h => (
                    <th key={h} className="sticky top-0 border-b border-ui-divider bg-ui-surface-elevated px-3 py-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {deals.map(d => (
                  <tr key={d.id}>
                    <td className="border-b border-ui-divider px-3 py-2 font-semibold text-ui-heading">{d.external_project_code ? `#${d.external_project_code}` : '—'}</td>
                    <td className="max-w-[380px] truncate border-b border-ui-divider px-3 py-2 text-ui-body" title={d.title ?? ''}>
                      {d.brand && <span className="font-medium text-ui-heading">{d.brand} · </span>}{d.title}
                    </td>
                    <td className="border-b border-ui-divider px-3 py-2">
                      <span className="whitespace-nowrap rounded-[4px] px-2 py-0.5 text-[12px] font-medium"
                        style={d.stage === 'closed_won'
                          ? { background: 'var(--status-t9-bg)', color: 'var(--status-t9-fg)' }
                          : { background: 'var(--status-t4-bg)', color: 'var(--status-t4-fg)' }}>
                        {PROMPT_STAGE_LABEL[d.stage] ?? d.stage}
                      </span>
                    </td>
                    <td className="border-b border-ui-divider px-3 py-2 text-ui-body">{branch(d.region)}</td>
                    <td className="whitespace-nowrap border-b border-ui-divider px-3 py-2 text-right">
                      <Button size="xs" onClick={() => setAdding(d.id)} disabled={busy === d.id}>Add to board</Button>{' '}
                      <Button size="xs" variant="ghost" onClick={() => void dismiss(d)} disabled={busy === d.id}>Not on the board</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ModalContent>
      </Modal>
      {adding && <AddToBoardDialog kind="opportunity" id={adding} open onOpenChange={o => { if (!o) setAdding(null); }} onDone={done} />}
    </>
  );
}
