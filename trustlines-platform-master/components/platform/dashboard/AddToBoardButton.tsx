'use client';

import { useEffect, useState } from 'react';
import { LayoutDashboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AddToBoardDialog } from '@/components/platform/dashboard/AddToBoardDialog';
import { PROMPT_STAGES } from '@/lib/board/placements';

// CRM Board deal window → "Add to T-Lines board" (board_deal_placements, migration 197). Shown on a
// deal in Ready to start / Deal closed, or one already on the board, to the people who may place it
// (the API's check answers 403 to everyone else, and the button stays hidden).

export function AddToBoardButton({ kind, id, stage }: { kind: 'opportunity' | 'potential'; id: string; stage: string }) {
  const [state, setState] = useState<{ placed: boolean; code: string | null } | null>(null);
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/board-placements?${new URLSearchParams({ kind, id, check: '1' })}`)
      .then(r => (r.ok ? r.json() : null))
      .then(b => {
        if (cancelled || !b || b.missingTable) return;
        const p = b.placement as { decision: string; code: string | null } | null;
        setState({ placed: p?.decision === 'placed', code: p?.decision === 'placed' ? p.code : null });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [kind, id, tick]);

  if (!state || (!state.placed && !(PROMPT_STAGES as readonly string[]).includes(stage))) return null;
  return (
    <>
      <Button variant={state.placed ? 'outline' : 'primary'} size="md" onClick={() => setOpen(true)}
        title={state.placed ? 'This job has its own card on the T-Lines board — change its code, stage or links' : 'Give this job its own card on the T-Lines board'}>
        <LayoutDashboard className="size-4" aria-hidden />
        {state.placed ? `On the board${state.code ? ` · #${state.code}` : ''}` : 'Add to T-Lines board'}
      </Button>
      {open && <AddToBoardDialog kind={kind} id={id} open onOpenChange={setOpen} onDone={() => setTick(t => t + 1)} />}
    </>
  );
}
