'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Radio } from 'lucide-react';
import { Button } from '@/components/ui/button';

// ClickUp Review → Live updates (migration 167): connected or not, when ClickUp last called us and
// when the last top-up ran; "Connect" registers the webhook in ClickUp (once).

interface Status {
  ready: boolean;
  error?: string;
  webhooks?: { id: string; endpoint: string; created_at: string }[];
  state?: { running_since: string | null; last_event_at: string | null; last_run_at: string | null } | null;
}

const fmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export function ClickUpLivePanel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [connecting, setConnecting] = useState(false);
  const load = useCallback(async () => {
    const res = await fetch('/api/clickup/live', { cache: 'no-store' }).catch(() => null);
    setStatus(res?.ok ? await res.json() : { ready: false, error: 'Could not read the live-update status' });
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function connect() {
    setConnecting(true);
    try {
      const res = await fetch('/api/clickup/live', { method: 'POST' });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error ?? 'Could not connect');
      toast.success('Live updates connected — ClickUp changes now come in as they happen');
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not connect'); }
    finally { setConnecting(false); }
  }

  const connected = !!status?.webhooks?.length;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-ui-divider bg-ui-surface px-4 py-3">
      <div className="flex min-w-0 items-start gap-3 text-[13px] text-ui-body">
        <Radio size={18} aria-hidden className="mt-0.5 shrink-0" style={{ color: connected ? 'var(--status-t9-fg)' : 'var(--ui-text-secondary)' }} />
        <div className="flex flex-col gap-0.5">
          <strong className="text-[14px]">{connected ? 'Live updates: on' : 'Live updates: off'}</strong>
          {!status ? <span>Checking…</span>
            : !status.ready ? <span>{status.error}</span>
            : connected ? (
              <span>
                New ClickUp contacts and deals come in as they are made; a deal follows its ClickUp task (fields changed here stay — the deal shows what ClickUp says).
                {' '}Last call from ClickUp: <b>{fmt(status.state?.last_event_at)}</b> · last top-up: <b>{fmt(status.state?.last_run_at)}</b>
                {status.state?.running_since && <> · <b>running now</b></>}
              </span>
            ) : (
              <span>Today ClickUp comes in once a night. Connect to bring new items and changes in as they happen (one webhook is added to the ClickUp workspace).</span>
            )}
        </div>
      </div>
      {status?.ready && !connected && (
        <Button variant="outline" size="toolbar" onClick={() => void connect()} disabled={connecting} aria-busy={connecting}>
          {connecting ? <Loader2 className="animate-spin" aria-hidden /> : <Radio aria-hidden />} Connect live updates
        </Button>
      )}
    </div>
  );
}
