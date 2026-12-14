'use client';

import { statusFill } from '@/lib/production/boardColors';

// A production status in the Trust System / Excel colours (lib/production/boardColors — the same
// palette as the Production board and its Excel export): Sent green, Ordered blue, Waiting Payment
// purple, Ready To Receive orange, Ready light green, Not Ordered red…

export const statusText = (s: string | null | undefined) =>
  (s ?? '').replace(/_/g, ' ').toLowerCase().replace(/(^|\s)\w/g, m => m.toUpperCase());

export function StatusPill({ status, small = false }: { status: string | null | undefined; small?: boolean }) {
  if (!status) return <>—</>;
  const t = statusFill(status);
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full font-semibold leading-none ${small ? 'h-4 px-1.5 text-[10px]' : 'h-5 px-2 text-[11px]'}`}
      style={t ? { background: `#${t.bg}`, color: `#${t.fg}` } : { background: 'var(--status-t0-bg)', color: 'var(--status-t0-fg)' }}
    >
      {statusText(status)}
    </span>
  );
}
