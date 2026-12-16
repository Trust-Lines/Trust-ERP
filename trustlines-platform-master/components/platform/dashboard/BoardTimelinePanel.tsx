'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlarmClock, Flag, Loader2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import {
  MAX_DAYS, PHASE_LABEL, STAGE_PHASE, STANDARD_DAYS, cardTimeline, daysBetween, timelineChip, utcToday,
  type TimelinePhase, type TimelineSetting,
} from '@/lib/board/timeline';
import { isoDateToUS as fmtDate } from '@/lib/formatters';
import type { BoardCardItem } from './BranchBoard';

// Card popup → Deadlines: the project's plan step by step. With the "Set project deadlines"
// switch a PM turns Priority on / off and gives any step its own number of days; the plan is
// worked out again as they type and saved with Save.

export function BoardTimelinePanel({ item, canEdit }: { item: BoardCardItem; canEdit: boolean }) {
  const router = useRouter();
  const base = item.timeline;
  const [setting, setSetting] = React.useState<TimelineSetting>(() => base?.setting ?? { priority: false, days: {} });
  const [saved, setSaved] = React.useState<TimelineSetting>(() => base?.setting ?? { priority: false, days: {} });
  const [busy, setBusy] = React.useState(false);
  if (!base) return null;

  const t = cardTimeline({ ...base, setting });
  const dirty = JSON.stringify(setting) !== JSON.stringify(saved);
  const current = STAGE_PHASE[t.stage];
  const today = utcToday();

  const setDays = (phase: TimelinePhase, raw: string) => setSetting(s => {
    const days = { ...s.days };
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isInteger(n) || n < 1) delete days[phase];
    else days[phase] = Math.min(n, MAX_DAYS);
    return { ...s, days };
  });

  const save = async () => {
    setBusy(true);
    const res = await fetch('/api/tlines-dashboard/timeline', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ card: { kind: item.kind, id: item.id, projectNo: item.projectNo ?? null }, ...setting }),
    }).catch(() => null);
    const b = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { toast.error(b?.error ?? 'Could not save the deadlines'); return; }
    setSaved(setting);
    toast.success('Deadlines saved');
    router.refresh();
  };

  const chip = timelineChip(t);
  return (
    <section aria-label="Deadlines" className="flex flex-col gap-3 rounded-[8px] border border-ui-divider bg-ui-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <AlarmClock size={18} aria-hidden />
          <h3 className="m-0 text-[16px] font-semibold text-ui-heading">Deadlines</h3>
          {chip && (
            <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold"
              style={t.status === 'late' ? { background: 'var(--status-t10-bg)', color: 'var(--status-t10-fg)' } : t.status === 'soon' ? { background: 'var(--status-t7-bg)', color: 'var(--status-t7-fg)' } : { background: 'var(--ui-hover-bg)', color: 'var(--ui-text-secondary)' }}>
              {chip}
            </span>
          )}
        </div>
        <label className="flex items-center gap-2 text-[13px] font-medium text-ui-body">
          <Flag size={14} aria-hidden /> Priority project
          <Switch checked={setting.priority} disabled={!canEdit} onCheckedChange={v => setSetting(s => ({ ...s, priority: !!v }))} aria-label="Priority project" />
        </label>
      </div>
      <p className="m-0 text-[13px] text-ui-text-secondary">
        {setting.priority
          ? `Priority: the standard times, from the day it entered Finalization (${t.start ? fmtDate(t.start) : 'today'}). About 4 months to the end of installation.`
          : t.installDate
            ? `Planned back from the installation date (${fmtDate(t.installDate)}): Installation and Shipped get their month, the earlier steps share the time left.${t.tight ? ' There is less time than the standard steps need — the steps are shortened.' : ''}`
            : 'No installation date yet. Set it on the card (Install) and the steps are planned back from it — or make the project Priority.'}
      </p>

      {t.plan && (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="text-left text-[12px] text-ui-text-secondary">
              <th className="py-1 pr-2 font-medium">Step</th>
              <th className="py-1 pr-2 font-medium">Days</th>
              <th className="py-1 pr-2 font-medium">From</th>
              <th className="py-1 font-medium">Must be done by</th>
            </tr>
          </thead>
          <tbody>
            {t.plan.map(step => {
              const isNow = step.phase === current || (current === 'msci' && step.phase === 'design_proposal' && today < step.end);
              const over = isNow && step.phase === current && daysBetween(today, step.end) < 0;
              return (
                <tr key={step.phase} className={`border-t border-ui-divider ${isNow ? 'font-semibold' : ''}`}>
                  <td className="py-1.5 pr-2 text-ui-body">{PHASE_LABEL[step.phase]}{isNow && <span className="ml-1.5 text-[11px] font-semibold text-ui-text-secondary">← now</span>}</td>
                  <td className="py-1.5 pr-2">
                    {canEdit ? (
                      <input type="number" min={1} max={MAX_DAYS} inputMode="numeric" aria-label={`${PHASE_LABEL[step.phase]} days`}
                        value={setting.days[step.phase] ?? ''} placeholder={String(step.days)} onChange={e => setDays(step.phase, e.target.value)}
                        title={`Standard: ${STANDARD_DAYS[step.phase]} days. Empty = ${setting.priority ? 'standard' : 'shared out by the system'}.`}
                        className="h-8 w-20 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2 text-[13px]" />
                    ) : (
                      <span>{step.days}{step.custom ? ' (set)' : ''}</span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2 text-ui-text-secondary">{fmtDate(step.start)}</td>
                  <td className="py-1.5" style={over ? { color: 'var(--status-t10-fg)' } : undefined}>{fmtDate(step.end)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {t.stage === 'ready' && <p className="m-0 text-[12px] text-ui-text-secondary">Ready For Installation has no time of its own — it waits for the installation date.</p>}

      {canEdit && (
        <div className="flex items-center justify-end gap-2">
          {dirty && (
            <button type="button" onClick={() => setSetting(saved)} className="h-9 rounded-[6px] px-3 text-[13px] font-medium text-ui-body hover:bg-ui-hover-bg">Undo changes</button>
          )}
          {Object.keys(setting.days).length > 0 && (
            <button type="button" onClick={() => setSetting(s => ({ ...s, days: {} }))} className="h-9 rounded-[6px] px-3 text-[13px] font-medium text-ui-body hover:bg-ui-hover-bg">Back to standard times</button>
          )}
          <button type="button" disabled={!dirty || busy} onClick={() => void save()}
            className="flex h-9 items-center gap-1.5 rounded-[6px] bg-[var(--color-secondary-700)] px-4 text-[13px] font-medium text-white enabled:hover:brightness-110 disabled:opacity-50">
            {busy && <Loader2 size={14} className="animate-spin" aria-hidden />} Save
          </button>
        </div>
      )}
    </section>
  );
}
