'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, TriangleAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { parseQuickView, type QuickViewTarget } from '@/lib/marketing/quickViewLink';
import { PROJECT_NO_RE } from '@/lib/keyClients/match';
import type { AlertDetail } from '@/lib/dataAlerts/checks';

interface Alert { id: string; check_key: string; subject_key: string; title: string; body: string; details: AlertDetail[] | null }

/** One record to show: its deal (when it has one) and the project number its card carries. */
interface Target { deal: QuickViewTarget | null; no: string | null }

/** "262" / "#262" → "262", "T1" → "T1"; codes like "R-12P" don't name a board card. */
function subjectNumber(subject: string | null | undefined): string | null {
  const s = String(subject ?? '').trim().replace(/^#/, '').toUpperCase();
  return PROJECT_NO_RE.test(s) ? s : null;
}

// Dashboard ?alert=<id>&i=<n>: walks the user through one data alert's records on the board. Each
// record opens in its project card (the deal's own card, else the card with the alert's project
// number) on that deal's tab; only a record with no card at all opens as the deal window. A bar
// at the bottom says what is wrong and steps to the other records ("2 of 2").
export function AlertWalker<T>({ alertId, startAt, findCard, openCard, openDealCard, closeCard }: {
  alertId: string;
  startAt: number;
  /** The board card for a deal id, else for a project number. */
  findCard: (dealId: string | null, projectNo: string | null) => T | null;
  /** Open the card, on this deal's tab when given. */
  openCard: (card: T, deal: QuickViewTarget | null) => void;
  /** A deal with no card on the board: the same project screen, built for the deal alone. */
  openDealCard: (deal: QuickViewTarget, label: string, sub: string | null, projectNo: string | null) => void;
  closeCard: () => void;
}) {
  const router = useRouter();
  const [alert, setAlert] = React.useState<Alert | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [index, setIndex] = React.useState(startAt);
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

  // Whatever card was open before belongs to something else.
  React.useEffect(() => { closeCard(); }, []);

  const targets = React.useMemo<Target[]>(() => {
    if (!alert) return [];
    const no = subjectNumber(alert.subject_key);
    const list = (alert.details ?? []).map(d => ({ deal: d.href ? parseQuickView(d.href) : null, no }));
    // A card placed with no deal behind it: the card itself.
    return list.length ? list : no ? [{ deal: null, no }] : [];
  }, [alert]);
  const count = targets.length;

  // Show record `index`: its project card on the board, else its deal.
  React.useEffect(() => {
    const t = targets[index];
    if (!t) return;
    const card = findCard(t.deal?.id ?? null, t.no);
    const d = alert?.details?.[index];
    if (card) { setOnBoard(true); openCard(card, t.deal); }
    else if (t.deal) { setOnBoard(false); openDealCard(t.deal, d?.label ?? 'Sales deal', d?.sub ?? null, t.no); }
    else { closeCard(); setOnBoard(false); }
    // findCard / openCard / closeCard come from the board and change with it; the record is what matters.
  }, [targets, index]);

  const close = () => { closeCard(); router.replace('/dashboard', { scroll: false }); };
  const label = alert?.details?.[index]?.label ?? (alert ? `#${alert.subject_key}` : '');

  return (
    <>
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
            Showing: <b>{label}</b> — {onBoard
              ? (targets[index]?.deal ? 'in its project card — Before Closed, on this deal' : 'its project card')
              : (targets[index]?.deal ? 'in the project screen, on this deal — it has no card on the board' : 'no card on the board')}
          </p>
        )}
      </div>
    </>
  );
}
