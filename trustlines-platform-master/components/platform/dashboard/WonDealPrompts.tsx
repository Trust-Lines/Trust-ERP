'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { LayoutDashboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LiveRefresh } from '@/components/platform/shared/LiveRefresh';
import { AddToBoardDialog } from '@/components/platform/dashboard/AddToBoardDialog';
import { PROMPT_STAGE_LABEL } from '@/lib/board/placements';

// Dashboard strip: a deal moved to READY TO START or DEAL CLOSED on the CRM Board (migration 197
// stamps opportunities.board_prompt_at) asks once whether it goes on the T-Lines board. Shown to the
// people who may add it (Roles → "Add deals to the T-Lines board", or a Coordinator): the API answers
// 403 to everyone else and the strip stays empty. Gone once each deal is added or dismissed.

interface PromptDeal { id: string; title: string | null; brand: string | null; external_project_code: string | null; stage: string; region: string | null }

const SHOWN = 4;

export function WonDealPrompts() {
  const router = useRouter();
  const [deals, setDeals] = React.useState<PromptDeal[]>([]);
  const [total, setTotal] = React.useState(0);
  const [all, setAll] = React.useState(false);
  const [adding, setAdding] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    fetch('/api/board-placements?prompts=1')
      .then(r => (r.ok ? r.json() : null))
      .then(b => { if (!cancelled && b) { setDeals(b.deals ?? []); setTotal(b.total ?? 0); } })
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
    setTotal(n => Math.max(0, n - 1));
  }

  if (!deals.length) return null;
  const shown = all ? deals : deals.slice(0, SHOWN);

  return (
    <section aria-label="Deals to put on the board"
      className="mt-3 flex flex-col gap-2 rounded-[8px] border border-solid px-4 py-2.5 text-[13px]"
      style={{ borderColor: 'var(--status-t4-fg)', background: 'var(--status-t4-bg)' }}>
      <LiveRefresh name="won-deal-prompts" tables={['opportunities']} />
      <div className="flex flex-wrap items-center gap-2 font-semibold text-ui-heading">
        <LayoutDashboard size={16} aria-hidden style={{ color: 'var(--status-t4-fg)' }} />
        {total} deal{total === 1 ? '' : 's'} moved to Ready to start / Deal closed — put {total === 1 ? 'it' : 'them'} on the T-Lines board?
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {shown.map(d => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="min-w-[80px] font-semibold text-ui-heading">{d.external_project_code ? `#${d.external_project_code}` : 'No Project#'}</span>
            <span className="min-w-0 max-w-[420px] flex-1 truncate text-ui-body" title={d.title ?? ''}>{d.brand ? `${d.brand} · ` : ''}{d.title}</span>
            <span className="rounded-[4px] px-2 py-0.5 text-[12px] font-medium" style={{ background: 'var(--status-t9-bg)', color: 'var(--status-t9-fg)' }}>{PROMPT_STAGE_LABEL[d.stage] ?? d.stage}</span>
            <span className="text-[12px] text-ui-text-secondary">{d.region?.replace('TLINES_', '') ?? '—'}</span>
            <Button size="xs" onClick={() => setAdding(d.id)} disabled={busy === d.id}>Add to board</Button>
            <Button size="xs" variant="ghost" onClick={() => void dismiss(d)} disabled={busy === d.id}>Not on the board</Button>
          </li>
        ))}
      </ul>
      {deals.length > SHOWN && (
        <Button size="xs" variant="ghost" className="self-start" onClick={() => setAll(v => !v)}>
          {all ? 'Show fewer' : `Show all ${deals.length}`}
        </Button>
      )}
      {adding && <AddToBoardDialog kind="opportunity" id={adding} open onOpenChange={o => { if (!o) setAdding(null); }} onDone={done} />}
    </section>
  );
}
