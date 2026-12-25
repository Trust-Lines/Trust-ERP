'use client';

// Project page: a project the Trust System doesn't have yet. "Send to Trust" opens it there for
// the Trust Lines team, once everything they need is filled in (lib/projects/quickOpen).

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Send } from 'lucide-react';

export function SendToTrustCard({ projectId, code, missing: initialMissing }: { projectId: string; code: string; missing: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(initialMissing);
  const ready = missing.length === 0;

  async function send() {
    if (!ready || busy) return;
    if (!window.confirm(`Send ${code} to the Trust System? The Trust Lines team will start working on it. It can't be taken back from here.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/send-to-trust`, { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (Array.isArray(body.missing)) setMissing(body.missing);
        toast.error(body.error ?? 'Could not send it to the Trust System');
        return;
      }
      toast.success(body.existed ? `${code} was already in the Trust System` : `${code} is in the Trust System`);
      router.refresh();
    } catch {
      toast.error('Could not reach the server — try again');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="region" aria-label="Send to the Trust System"
      className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-ui-divider bg-ui-surface-elevated px-4 py-3"
    >
      <div className="flex flex-col gap-1">
        <span className="text-[14px] font-semibold text-ui-heading">Not in the Trust System yet</span>
        <span className="text-[12px] text-ui-body">
          {ready ? 'Everything the Trust Lines team needs is filled in.' : `Fill in first: ${missing.join(' · ')}`}
        </span>
      </div>
      <button type="button" className="btn btn-primary btn-sm inline-flex items-center gap-1.5" onClick={send} disabled={!ready || busy}>
        <Send aria-hidden size={14} /> {busy ? 'Sending…' : 'Send to Trust'}
      </button>
    </div>
  );
}
