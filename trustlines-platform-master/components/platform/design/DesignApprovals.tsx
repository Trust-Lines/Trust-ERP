'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import { InlineNotice } from '@/components/ui/inline-notice';
import { cn } from '@/lib/utils';
import { approvalStatus, type DesignApproval, type DesignApprovalItem } from '@/lib/design/approvals';

// Design → a design's page → approval boxes on Plan Layout, Estimate, Design Proposal (per version)
// and Dimension Plan (migration 191). Who may tick a box: Roles → Signatures → "Design · … approval".

export interface ApprovalData { approvals: DesignApproval[]; versions: string[]; notReady: string | null; loading: boolean }

export function useDesignApprovals(designKey: string, enabled: boolean) {
  const [data, setData] = useState<ApprovalData>({ approvals: [], versions: [], notReady: null, loading: enabled });
  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      const r = await fetch(`/api/design/approvals/${encodeURIComponent(designKey)}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? 'Could not load approvals');
      setData({ approvals: j.approvals ?? [], versions: j.versions ?? [], notReady: j.notReady ?? null, loading: false });
    } catch (e) {
      setData(d => ({ ...d, loading: false }));
      toast.error(e instanceof Error ? e.message : 'Could not load approvals');
    }
  }, [designKey, enabled]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, reload };
}

/** ✓ on a tab whose boxes are all ticked. */
export function ApprovalTabMark({ item, data }: { item: DesignApprovalItem; data: ApprovalData }) {
  const { done, total } = approvalStatus(item, data.approvals, data.versions);
  if (total === 0 || done < total) return null;
  return <CheckCircle2 size={14} aria-label="Approved" className="text-success-normal" />;
}

function fmt(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function ApprovalBar({ designKey, item, label, data, canApprove, onChanged }: {
  designKey: string; item: DesignApprovalItem; label: string; data: ApprovalData; canApprove: boolean; onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const boxes = item === 'design_proposal' && data.versions.length ? data.versions : [''];

  async function toggle(version: string, approved: boolean) {
    setBusy(version);
    try {
      const r = await fetch(`/api/design/approvals/${encodeURIComponent(designKey)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item, version, approved }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? 'Could not save');
      toast.success(approved ? `${label}${version ? ` ${version}` : ''} approved` : 'Approval removed');
      onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(null); }
  }

  return (
    <div className="flex flex-col gap-2 rounded-[8px] border border-solid border-ui-divider bg-ui-surface px-4 py-3">
      <span className="text-[12px] font-semibold uppercase tracking-[0.04em] text-ui-text-secondary">Approval</span>
      {data.notReady ? <InlineNotice tone="info">{data.notReady}</InlineNotice>
        : data.loading ? <span className="flex items-center gap-2 text-[13px] text-ui-text-secondary"><Loader2 size={14} className="animate-spin" aria-hidden /> Loading…</span>
        : (
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            {boxes.map(v => {
              const a = data.approvals.find(x => x.item === item && x.version.toLowerCase() === v.toLowerCase());
              const id = `appr-${item}-${v || 'one'}`;
              return (
                <div key={v || 'one'} className="flex items-center gap-2.5">
                  {busy === v ? <Loader2 size={18} className="animate-spin text-ui-text-secondary" aria-hidden /> : (
                    <Checkbox id={id} checked={!!a} disabled={!canApprove || busy !== null} onCheckedChange={c => void toggle(v, c === true)} />
                  )}
                  <label htmlFor={id} className={cn('flex flex-col leading-tight', canApprove ? 'cursor-pointer' : 'cursor-default')}>
                    <span className="text-[13px] font-semibold text-ui-body">{v ? `${v} approved` : 'Approved'}</span>
                    <span className="text-[12px] text-ui-text-secondary">
                      {a ? `${a.approvedByName ?? 'Someone'} · ${fmt(a.approvedAt)}` : canApprove ? 'Not approved yet' : 'Not approved yet — you cannot sign this'}
                    </span>
                  </label>
                </div>
              );
            })}
          </div>
        )}
    </div>
  );
}
