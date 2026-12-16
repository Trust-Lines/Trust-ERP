'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CalendarClock, CircleCheck, Flag, Loader2 } from 'lucide-react';
import { Modal, ModalContent } from '@/components/ui/modal';
import { Switch } from '@/components/ui/switch';
import {
  MAX_DAYS, PHASE_LABEL, STAGE_PHASE, STANDARD_DAYS, cardTimeline, daysBetween, timelineChip, utcToday,
  type CardTimeline, type TimelinePhase, type TimelineSetting,
} from '@/lib/board/timeline';
import { isoDateToUS as fmtDate } from '@/lib/formatters';
import type { BoardCardItem } from './BranchBoard';

// Card popup → the project's deadline strip: one horizontal line, a piece per step with its
// name above and its end date under, done steps filled, the current one marked with "today".
// Everyone sees the strip. People with "Set project deadlines" (GM, or the Coordinator) get a
// "Set deadline" button: a window to make the project Priority or give steps their own days.

const SHORT: Record<TimelinePhase, string> = {
  design_proposal: 'Design proposal', msci: 'MSCI', technical: 'PO + PF',
  production: 'Production', shipped: 'Shipped', installation: 'Installation',
};
const RED = { background: 'var(--status-t10-bg)', color: 'var(--status-t10-fg)' };
const AMBER = { background: 'var(--status-t7-bg)', color: 'var(--status-t7-fg)' };
const GREY = { background: 'var(--ui-hover-bg)', color: 'var(--ui-text-secondary)' };

export function BoardTimelinePanel({ item, canEdit }: { item: BoardCardItem; canEdit: boolean }) {
  const base = item.timeline;
  const [setting, setSetting] = React.useState<TimelineSetting>(() => base?.setting ?? { priority: false, days: {} });
  const [editing, setEditing] = React.useState(false);
  if (!base) return null;
  const t = cardTimeline({ ...base, setting });
  const chip = timelineChip(t);

  return (
    <section aria-label="Deadline" className="flex flex-col gap-2 rounded-[8px] border border-ui-divider bg-ui-surface px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-semibold text-ui-heading">Deadline</span>
        {setting.priority && (
          <span className="inline-flex h-5 items-center gap-1 rounded-full border border-current px-2 text-[11px] font-semibold text-ui-body"><Flag size={11} aria-hidden /> Priority</span>
        )}
        {chip && <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={t.status === 'late' ? RED : t.status === 'soon' ? AMBER : GREY}>{chip}</span>}
        <span className="text-[12px] text-ui-text-secondary">
          {t.plan
            ? (setting.priority ? 'Standard times from Finalization' : `Planned back from installation ${fmtDate(t.installDate!)}`)
            : 'No installation date yet — set it on the card to plan the steps'}
        </span>
        {canEdit && (
          <button type="button" onClick={() => setEditing(true)}
            className="ml-auto flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--ui-input-border)] px-3 text-[12px] font-medium text-ui-body hover:text-ui-heading">
            <CalendarClock size={14} aria-hidden /> Set deadline
          </button>
        )}
      </div>
      {t.plan && <DeadlineLine t={t} />}
      {editing && (
        <SetDeadline item={item} base={base} saved={setting} onClose={() => setEditing(false)}
          onSaved={s => { setSetting(s); setEditing(false); }} />
      )}
    </section>
  );
}

/** The line: a piece per step, as long as its days. Done steps green; in the current one the
 *  part already used is filled up to today's dot, the rest pale (red once it runs late); the
 *  next steps grey. Step names above, must-be-done-by dates under. */
function DeadlineLine({ t }: { t: CardTimeline }) {
  const today = utcToday();
  const current = STAGE_PHASE[t.stage];
  const plan = t.plan!;
  const currentIdx = current ? plan.findIndex(s => s.phase === current) : -1;
  // Ready For Installation: past Shipped, waiting for Installation.
  const reached = currentIdx >= 0 ? currentIdx : t.stage === 'ready' ? plan.findIndex(s => s.phase === 'installation') : -1;
  const GREEN = 'var(--color-success-dark)';
  const RED = 'var(--status-t10-fg)';
  const ACCENT = 'var(--color-secondary-700)';
  const steps = plan.map((step, i) => {
    const subDone = current === 'msci' && step.phase === 'design_proposal';
    const now = step.phase === current || (subDone && today < step.end);
    const done = reached >= 0 && !now && (i < reached || (subDone && today >= step.end));
    const left = daysBetween(today, step.end);
    const late = now && left < 0;
    const used = now ? Math.min(100, Math.max(3, (daysBetween(step.start, today) / Math.max(1, step.days)) * 100)) : 0;
    // Short steps stay readable: every piece gets at least a tenth of a month.
    return { step, now, done, left, late, used, grow: Math.max(step.days, 10) };
  });
  return (
    <div className="flex w-full flex-col gap-1.5 pt-1" role="list" aria-label="Steps">
      {/* Names */}
      <div className="flex w-full gap-[3px]">
        {steps.map(({ step, now, done, left, late, grow }) => (
          <div key={step.phase} className="flex min-w-0 items-center gap-1 px-0.5" style={{ flex: `${grow} 1 0` }}>
            {done && <CircleCheck size={12} aria-hidden className="shrink-0" style={{ color: GREEN }} />}
            <span className={`truncate text-[12px] leading-tight ${now ? 'font-bold text-ui-heading' : done ? 'font-medium text-ui-body' : 'text-ui-text-secondary'}`}>{SHORT[step.phase]}</span>
            {now && (
              <span className="shrink-0 rounded-full px-1.5 py-px text-[10px] font-bold leading-tight text-white" style={{ background: late ? RED : ACCENT }}>
                {late ? `${-left}d late` : left === 0 ? 'due today' : `${left}d left`}
              </span>
            )}
          </div>
        ))}
      </div>
      {/* Track */}
      <div className="flex w-full items-center gap-[3px]">
        {steps.map(({ step, now, done, late, used, grow }, i) => (
          <div key={step.phase} role="listitem" className="relative h-2.5" style={{ flex: `${grow} 1 0` }}
            title={`${PHASE_LABEL[step.phase]}: ${fmtDate(step.start)} → ${fmtDate(step.end)} (${step.days} days${step.custom ? ', set by hand' : ''})`}>
            <div className={`h-full overflow-hidden ${i === 0 ? 'rounded-l-full' : ''} ${i === steps.length - 1 ? 'rounded-r-full' : ''}`}
              style={{ background: done ? GREEN : now ? `color-mix(in srgb, ${late ? RED : ACCENT} 22%, transparent)` : 'var(--ui-divider)' }}>
              {now && <div className="h-full" style={{ width: `${late ? 100 : used}%`, background: late ? RED : ACCENT }} />}
            </div>
            {now && (
              <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_1px_4px_rgba(0,0,0,0.35)]"
                style={{ left: `${late ? 100 : used}%`, background: late ? RED : ACCENT }} aria-label="Today" />
            )}
          </div>
        ))}
      </div>
      {/* Dates */}
      <div className="flex w-full gap-[3px]">
        {steps.map(({ step, now, late, grow }) => (
          <div key={step.phase} className="min-w-0 truncate px-0.5 text-right text-[11px] leading-tight"
            style={{ flex: `${grow} 1 0`, color: late ? RED : now ? 'var(--ui-heading)' : 'var(--ui-text-secondary)', fontWeight: now ? 700 : 400 }}>
            {fmtDate(step.end)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** "Set deadline": Priority on / off and each step's own days. */
function SetDeadline({ item, base, saved, onClose, onSaved }: {
  item: BoardCardItem; base: CardTimeline; saved: TimelineSetting; onClose: () => void; onSaved: (s: TimelineSetting) => void;
}) {
  const router = useRouter();
  const [setting, setSetting] = React.useState<TimelineSetting>(saved);
  const [busy, setBusy] = React.useState(false);
  const t = cardTimeline({ ...base, setting });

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
    if (!res?.ok) { toast.error(b?.error ?? 'Could not save the deadline'); return; }
    toast.success('Deadline saved');
    onSaved(setting);
    router.refresh();
  };

  return (
    <Modal open onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent size="xl" layerClassName="z-[10002]" title={`Set deadline — ${item.projectNo ? `#${item.projectNo} ` : ''}${item.title}`}
        description={setting.priority
          ? 'Priority: the standard times, from the day the project entered Finalization.'
          : 'Planned back from the installation date: Installation and Shipped get their month, the earlier steps share the time left. Leave a step empty to let the system work it out.'}
        footer={(
          <div className="flex w-full items-center justify-end gap-2">
            {Object.keys(setting.days).length > 0 && (
              <button type="button" onClick={() => setSetting(s => ({ ...s, days: {} }))} className="h-9 rounded-[6px] px-3 text-[13px] font-medium text-ui-body hover:bg-ui-hover-bg">Back to standard times</button>
            )}
            <button type="button" onClick={onClose} className="h-9 rounded-[6px] px-3 text-[13px] font-medium text-ui-body hover:bg-ui-hover-bg">Cancel</button>
            <button type="button" disabled={busy || JSON.stringify(setting) === JSON.stringify(saved)} onClick={() => void save()}
              className="flex h-9 items-center gap-1.5 rounded-[6px] bg-[var(--color-secondary-700)] px-4 text-[13px] font-medium text-white enabled:hover:brightness-110 disabled:opacity-50">
              {busy && <Loader2 size={14} className="animate-spin" aria-hidden />} Save
            </button>
          </div>
        )}>
        <div className="flex flex-col gap-4">
          <label className="flex items-center justify-between gap-3 rounded-[8px] border border-ui-divider px-3 py-2.5 text-[14px] font-medium text-ui-heading">
            <span className="flex items-center gap-2"><Flag size={16} aria-hidden /> Priority project</span>
            <Switch checked={setting.priority} onCheckedChange={v => setSetting(s => ({ ...s, priority: !!v }))} aria-label="Priority project" />
          </label>
          {t.plan ? <DeadlineLine t={t} /> : (
            <p className="m-0 text-[13px] text-ui-text-secondary">No installation date yet: set it on the card, or make the project Priority.</p>
          )}
          {t.tight && !setting.priority && <p className="m-0 text-[12px]" style={{ color: 'var(--status-t7-fg)' }}>There is less time than the standard steps need — the steps are shortened.</p>}
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-2 text-[13px]">
            <span className="text-[12px] font-medium text-ui-text-secondary">Step</span>
            <span className="text-[12px] font-medium text-ui-text-secondary">Days</span>
            <span className="text-[12px] font-medium text-ui-text-secondary">Done by</span>
            {(t.plan ?? []).map(step => (
              <React.Fragment key={step.phase}>
                <span className="text-ui-body">{PHASE_LABEL[step.phase]}</span>
                <input type="number" min={1} max={MAX_DAYS} inputMode="numeric" aria-label={`${PHASE_LABEL[step.phase]} days`}
                  value={setting.days[step.phase] ?? ''} placeholder={String(step.days)} onChange={e => setDays(step.phase, e.target.value)}
                  title={`Standard: ${STANDARD_DAYS[step.phase]} days`}
                  className="h-8 w-20 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2 text-[13px]" />
                <span className="text-ui-text-secondary">{fmtDate(step.end)}</span>
              </React.Fragment>
            ))}
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
}
