'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CheckCircle2, RefreshCw, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LiveRefresh } from '@/components/platform/shared/LiveRefresh';
import { formatDay } from '@/lib/formatDate';

/** "3 min ago" — in the viewer's own clock. */
function ago(iso: string, now: number): string {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : formatDay(iso);
}

export function DataAlertsStripView({ high, medium, top, lastRunAt, lastRunFailed }: {
  high: number; medium: number; top: { id: string; severity: 'high' | 'medium'; title: string }[];
  lastRunAt: string | null; lastRunFailed: boolean;
}) {
  const router = useRouter();
  const [running, setRunning] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  async function runNow() {
    setRunning(true);
    const res = await fetch('/api/data-alerts', { method: 'POST' }).catch(() => null);
    const b = res ? await res.json().catch(() => null) : null;
    setRunning(false);
    if (!res?.ok) { toast.error(b?.error ?? 'The checks failed'); return; }
    toast.success(`Checked: ${b.found} problem${b.found === 1 ? '' : 's'}, ${b.opened} new, ${b.resolved} fixed`);
    router.refresh();
  }

  const total = high + medium;
  const checked = lastRunAt ? `checked ${ago(lastRunAt, now)}${lastRunFailed ? ' (last run failed)' : ''}` : 'not checked yet';

  return (
    <section
      aria-label="Data alerts"
      className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[8px] border border-solid px-4 py-2.5 text-[13px]"
      style={total
        ? { borderColor: high ? 'var(--status-t7-fg)' : 'var(--status-t2-fg)', background: high ? 'var(--status-t7-bg)' : 'var(--status-t2-bg)' }
        : { borderColor: 'var(--status-t9-fg)', background: 'var(--status-t9-bg)' }}
    >
      {/* Live: a new or fixed alert shows here without reloading the page. */}
      <LiveRefresh name="data-alerts" tables={['data_alerts', 'data_alert_runs']} />
      {total ? (
        <>
          <Link href="/data-alerts" className="inline-flex items-center gap-1.5 font-semibold text-ui-heading hover:underline">
            <TriangleAlert size={16} aria-hidden style={{ color: high ? 'var(--status-t7-fg)' : 'var(--status-t2-fg)' }} />
            Data Alerts: {high ? `${high} need attention` : ''}{high && medium ? ' · ' : ''}{medium ? `${medium} to check` : ''}
          </Link>
          <ul className="m-0 flex min-w-0 flex-1 list-none flex-wrap gap-x-4 gap-y-1 p-0">
            {top.map(a => (
              <li key={a.id} className="min-w-0 max-w-[420px] truncate">
                <Link href={`/dashboard?alert=${a.id}`} scroll={false} className="text-ui-body hover:underline" title={`Show: ${a.title}`}>{a.title}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <span className="inline-flex flex-1 items-center gap-1.5 font-semibold text-ui-heading">
          <CheckCircle2 size={16} aria-hidden style={{ color: 'var(--status-t9-fg)' }} /> No data problems found
        </span>
      )}
      <span className="text-[12px] text-ui-text-secondary">{checked}</span>
      <Button variant="ghost" size="xs" onClick={() => void runNow()} disabled={running}>
        <RefreshCw className={running ? 'animate-spin' : ''} aria-hidden /> {running ? 'Checking…' : 'Check now'}
      </Button>
    </section>
  );
}
