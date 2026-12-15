'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, TriangleAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { OpportunityQuickView } from '@/components/platform/marketing/OpportunityQuickView';
import { parseQuickView, type QuickViewTarget } from '@/lib/marketing/quickViewLink';
import type { AlertDetail } from '@/lib/dataAlerts/checks';

interface Alert { id: string; title: string; body: string; details: AlertDetail[] | null }

// Dashboard ?alert=<id>&i=<n>: walks the user through one data alert's records on the board. Each
// record opens as its card when it is on the board, else as its deal; a bar on top says what is
// wrong and steps to the other records ("2 of 2"), so a duplicate is seen next to its twin.
export function AlertWalker<T>({ alertId, startAt, findCard, openCard, closeCard, assignees }: {
  alertId: string;
  startAt: number;
  /** The board card for a deal id, when it is on the board. */
  findCard: (id: string) => T | null;
  openCard: (card: T) => void;
  closeCard: () => void;
  assignees: { id: string; full_name: string }[];
}) {
  const router = useRouter();
  const [alert, setAlert] = React.useState<Alert | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [index, setIndex] = React.useState(startAt);
  const [deal, setDeal] = React.useState<QuickViewTarget | null>(null);
  const [onBoard, setOnBoard] = React.useState(true);

  React.useEffect(() => {
    let live = true;
    setAlert(null); setError(null); setIndex(startAt);
    fetch(`/api/data-alerts?id=${encodeURIComponent(alertId)}`)
      .then(r => r.json().then(b => ({ ok: r.ok, b })))
      .then(({ ok, b }) => { if (!live) return; if (ok) setAlert(b.alert); else setError(b.error ?? 'Could not load the alert'); })
      .catch(() => live && setError('Could not load the alert'));
    return () => { live = false; };
  }, [alertId, startAt]);

  const targets = React.useMemo(
    () => (alert?.details ?? []).map(d => (d.href ? parseQuickView(d.href) : null)),
    [alert],
  );
  const count = targets.length;

  // Show record `index`: its card on the board, else its deal.
  React.useEffect(() => {
    const t = targets[index];
    if (!t) { setDeal(null); return; }
    const card = findCard(t.id);
    if (card) { setDeal(null); setOnBoard(true); openCard(card); } else { closeCard(); setOnBoard(false); setDeal(t); }
    // findCard / openCard / closeCard come from the board and change with it; the record is what matters.
  }, [targets, index]);

  const close = () => { closeCard(); setDeal(null); router.replace('/dashboard', { scroll: false }); };
  const label = alert?.details?.[index]?.label ?? '';

  return (
    <>
      {deal && <OpportunityQuickView opportunityId={deal.id} kind={deal.kind} assignees={assignees} onClose={() => setDeal(null)} />}
      <div
        role="region" aria-label="Data alert"
        // A card or deal pop-up is open under this bar: a click here must not count as a click outside it.
        onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}
        className="fixed inset-x-0 bottom-4 z-[10050] mx-auto flex w-[min(920px,calc(100vw-32px))] flex-col gap-1.5 rounded-[10px] border border-solid px-4 py-3 text-[13px] shadow-lg"
        style={{ borderColor: 'var(--status-t7-fg)', background: 'var(--status-t7-bg)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <TriangleAlert size={16} aria-hidden style={{ color: 'var(--status-t7-fg)' }} />
          <b className="min-w-0 flex-1 truncate text-ui-heading">{alert?.title ?? (error ?? 'Loading the alert…')}</b>
          {count > 1 && (
            <span className="flex items-center gap-1">
              <Button variant="outline" size="xs" disabled={index === 0} onClick={() => setIndex(i => Math.max(0, i - 1))} aria-label="Previous record">
                <ChevronLeft aria-hidden />
              </Button>
              <span className="min-w-[52px] text-center font-semibold">{index + 1} of {count}</span>
              <Button variant="outline" size="xs" disabled={index >= count - 1} onClick={() => setIndex(i => Math.min(count - 1, i + 1))} aria-label="Next record">
                Show the other <ChevronRight aria-hidden />
              </Button>
            </span>
          )}
          <Link href="/data-alerts" className="text-[12px] font-medium text-ui-link hover:underline">All alerts</Link>
          <Button variant="ghost" size="xs" onClick={close} aria-label="Close the alert"><X aria-hidden /></Button>
        </div>
        {alert && <p className="m-0 text-ui-body">{alert.body}</p>}
        {alert && count > 0 && (
          <p className="m-0 text-[12px] text-ui-text-secondary">
            Showing: <b>{label}</b> — {onBoard ? 'its card on the board' : 'its deal (it has no card on the board)'}
          </p>
        )}
      </div>
    </>
  );
}
