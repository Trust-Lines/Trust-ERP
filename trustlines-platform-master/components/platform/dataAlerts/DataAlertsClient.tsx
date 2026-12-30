'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, ExternalLink, RefreshCw, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageCrumbs } from '@/components/platform/shared/PageCrumbs';
import { LiveRefresh } from '@/components/platform/shared/LiveRefresh';
import { HEADING } from '@/components/platform/shared/panelStyles';
import { CHECK_LABEL, type AlertDetail } from '@/lib/dataAlerts/checks';
import { isoDateToDMY as fmtDate } from '@/lib/formatters';
import { cn } from '@/lib/utils';

export interface AlertRow {
  id: string; check_key: string; subject_key: string; severity: 'high' | 'medium';
  title: string; body: string; details: AlertDetail[] | null;
  first_seen_at: string; last_seen_at: string; resolved_at: string | null; dismissed_at: string | null;
}

type Tab = 'open' | 'fine' | 'fixed';

export function DataAlertsClient({ alerts, loadError }: { alerts: AlertRow[]; loadError: string | null }) {
  const router = useRouter();
  const [tab, setTab] = React.useState<Tab>('open');
  const [running, setRunning] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  const groups: Record<Tab, AlertRow[]> = {
    open: alerts.filter(a => !a.resolved_at && !a.dismissed_at)
      .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1)),
    fine: alerts.filter(a => !a.resolved_at && !!a.dismissed_at),
    fixed: alerts.filter(a => !!a.resolved_at),
  };
  const list = groups[tab];

  async function runNow() {
    setRunning(true);
    const res = await fetch('/api/data-alerts', { method: 'POST' }).catch(() => null);
    const b = res ? await res.json().catch(() => null) : null;
    setRunning(false);
    if (!res?.ok) { toast.error(b?.error ?? 'The checks failed'); return; }
    toast.success(`Checked: ${b.found} problem${b.found === 1 ? '' : 's'}, ${b.opened} new, ${b.resolved} fixed${b.skipped?.length ? ' · Trust System unreachable, its check skipped' : ''}`);
    router.refresh();
  }

  async function setFine(a: AlertRow, dismissed: boolean) {
    setBusy(a.id);
    const res = await fetch('/api/data-alerts', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.id, dismissed }),
    }).catch(() => null);
    const b = res ? await res.json().catch(() => null) : null;
    setBusy(null);
    if (!res?.ok) { toast.error(b?.error ?? 'Could not save'); return; }
    toast.success(dismissed ? 'Marked as fine — it comes back only if something new appears' : 'Back on the open list');
    router.refresh();
  }

  const TABS: [Tab, string][] = [['open', 'Open'], ['fine', 'Marked fine'], ['fixed', 'Fixed (30 days)']];

  return (
    <div className="flex flex-col gap-[30px]">
      {/* Live: alerts found or fixed while the page is open show up without reloading. */}
      <LiveRefresh name="data-alerts-page" tables={['data_alerts', 'data_alert_runs']} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-[5px] leading-[1.35]">
          <PageCrumbs items={[{ label: 'Admin', href: '/team' }, { label: 'Data Alerts', href: '/data-alerts' }]} />
          <h1 className={cn('m-0 text-[28px] font-semibold leading-[1.35]', HEADING)}>Data Alerts</h1>
          <p className="m-0 text-[13px] text-ui-body">
            The system checks its own data whenever it changes (and every 15 minutes) and tells you what looks wrong — the same project number on several deals,
            cards on the board that no system has data for. New problems also come to your notifications.
          </p>
        </div>
        <Button variant="outline" size="toolbar" onClick={() => void runNow()} disabled={running || !!loadError}>
          <RefreshCw className={running ? 'animate-spin' : ''} aria-hidden /> {running ? 'Checking…' : 'Check now'}
        </Button>
      </div>

      {loadError ? (
        <EmptyState icon={<AlertTriangle />} title="Data alerts aren’t available" description={loadError} />
      ) : (
        <>
          <div role="tablist" aria-label="Alerts" className="flex gap-2">
            {TABS.map(([k, label]) => (
              <button
                key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={cn(
                  'cursor-pointer rounded-[6px] border border-solid px-3 py-1.5 text-[13px] font-semibold transition-colors',
                  tab === k ? 'border-[var(--color-secondary-500)] bg-ui-selected-bg text-ui-heading' : 'border-ui-divider bg-ui-input-bg text-ui-body hover:bg-ui-hover-bg',
                )}
              >
                {label} <span className="ml-1 text-ui-text-secondary">{groups[k].length}</span>
              </button>
            ))}
          </div>

          {list.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 />}
              title={tab === 'open' ? 'Nothing looks wrong' : tab === 'fine' ? 'Nothing marked fine' : 'Nothing fixed in the last 30 days'}
              description={tab === 'open' ? 'Use “Check now” to run the checks again.' : undefined}
            />
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {list.map(a => (
                <li key={a.id} className="rounded-[8px] border border-solid border-ui-divider bg-ui-surface-elevated p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={a.severity === 'high'
                            ? { background: 'var(--status-t7-bg)', color: 'var(--status-t7-fg)' }
                            : { background: 'var(--status-t2-bg)', color: 'var(--status-t2-fg)' }}
                        >
                          {a.severity === 'high' ? 'Needs attention' : 'Check'}
                        </span>
                        <span className="text-[12px] text-ui-text-secondary">{CHECK_LABEL[a.check_key] ?? a.check_key}</span>
                      </div>
                      <h2 className={cn('m-0 text-[16px] font-semibold', HEADING)}>
                        {/* Show me: the dashboard opens this alert's cards one after the other. */}
                        <Link href={`/dashboard?alert=${a.id}`} className="hover:underline">{a.title}</Link>
                      </h2>
                      <p className="m-0 text-[13px] text-ui-body">{a.body}</p>
                      {!!a.details?.length && (
                        <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
                          {a.details.map((d, i) => (
                            <li key={i} className="flex flex-wrap items-center gap-2 text-[13px]">
                              {d.href ? (
                                <Link href={`/dashboard?alert=${a.id}&i=${i}`} className="inline-flex items-center gap-1 font-medium text-ui-link hover:underline" title="Show it on the dashboard">
                                  {d.label} <ExternalLink size={12} aria-hidden />
                                </Link>
                              ) : <span className="font-medium">{d.label}</span>}
                              {d.sub && <span className="text-ui-text-secondary">{d.sub}</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="m-0 mt-1 text-[12px] text-ui-text-secondary">
                        First seen {fmtDate(a.first_seen_at.slice(0, 10))} · last checked {fmtDate(a.last_seen_at.slice(0, 10))}
                        {a.resolved_at && ` · fixed ${fmtDate(a.resolved_at.slice(0, 10))}`}
                      </p>
                    </div>
                    {!a.resolved_at && (
                      a.dismissed_at ? (
                        <Button variant="ghost" size="sm" disabled={busy === a.id} onClick={() => void setFine(a, false)}>
                          <Undo2 aria-hidden /> Back to open
                        </Button>
                      ) : (
                        <Button variant="outline" size="sm" disabled={busy === a.id} onClick={() => void setFine(a, true)}>
                          <CheckCircle2 aria-hidden /> It’s fine
                        </Button>
                      )
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
