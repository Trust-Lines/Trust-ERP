'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CalendarClock, CircleCheck, Flag, Loader2 } from 'lucide-react';
import { Modal, ModalContent } from '@/components/ui/modal';
import { Switch } from '@/components/ui/switch';
import {
  FIXED_PHASES, MAX_DAYS, MIN_DAYS, PHASE_LABEL, STAGE_PHASE, STANDARD_DAYS, addDays, cardTimeline, daysBetween, timelineChip, utcToday,
  type CardTimeline, type CardTimelineInput, type TimelinePhase, type TimelineSetting,
} from '@/lib/board/timeline';
import { isoDateToDMY as fmtDate } from '@/lib/formatters';
import type { BoardCardItem } from './BranchBoard';
import { DateInput } from '@/components/ui/date-input';

// Card popup → the project's deadline strip: one horizontal line, a piece per step with its
// name above and its end date under, done steps filled, the current one marked with "today".
// Everyone sees the strip. People with "Set project deadlines" (GM, or the Coordinator) get a
// "Set deadline" button: a window to make the project Priority or give steps their own days.
// When the installation date can't be made, a red box proposes the earliest date that can.

const SHORT: Record<TimelinePhase, string> = {
  design_proposal: 'Design proposal', msci: 'MSCI', technical: 'PO + PF',
  production: 'Production', shipped: 'Shipped', installation: 'Installation',
};
const RED = { background: 'var(--status-t10-bg)', color: 'var(--status-t10-fg)' };
const AMBER = { background: 'var(--status-t7-bg)', color: 'var(--status-t7-fg)' };
const GREY = { background: 'var(--ui-hover-bg)', color: 'var(--ui-text-secondary)' };

export function BoardTimelinePanel({ item, canEdit, onSetInstall }: {
  item: BoardCardItem; canEdit: boolean; onSetInstall?: (date: string) => Promise<boolean>;
}) {
  const given = item.timeline;
  const [setting, setSetting] = React.useState<TimelineSetting>(() => given?.setting ?? { priority: false, days: {} });
  const [installDate, setInstallDate] = React.useState<string | null>(given?.installDate ?? null);
  const [editing, setEditing] = React.useState(false);
  if (!given) return null;
  const base = { ...given, installDate };
  const t = cardTimeline({ ...base, setting });
  const apply = onSetInstall ? async (d: string) => { if (await onSetInstall(d)) setInstallDate(d); } : undefined;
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
          {!t.installDate
            ? 'No installation date yet — standard times from Finalization'
            : setting.priority
              ? `Priority: installation ${fmtDate(t.installDate)} is fixed — the steps are squeezed to make it`
              : `Planned back from installation ${fmtDate(t.installDate)}`}
        </span>
        {canEdit && (
          <button type="button" onClick={() => setEditing(true)}
            className="ml-auto flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--ui-input-border)] px-3 text-[12px] font-medium text-ui-body hover:text-ui-heading">
            <CalendarClock size={14} aria-hidden /> Set deadline
          </button>
        )}
      </div>
      <InstallWarning t={t} onApply={apply} />
      {t.plan && <DeadlineLine t={t} />}
      {editing && (
        <SetDeadline item={item} base={base} saved={setting} onApply={apply} onClose={() => setEditing(false)}
          onSaved={s => { setSetting(s); setEditing(false); }} />
      )}
    </section>
  );
}

/** What the plan means right now: behind (slipped / catch-up plan), squeezed, or no date. */
function InstallWarning({ t, onApply }: { t: CardTimeline; onApply?: (date: string) => Promise<void> }) {
  const [busy, setBusy] = React.useState(false);
  const install = t.installDate ? fmtDate(t.installDate) : null;
  const ahead = (t.plan ?? []).filter(s => !FIXED_PHASES.includes(s.phase) && s.end >= utcToday());
  const finishBy = ahead.length > 0 && (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-0.5 p-0">
      {ahead.map(s => <li key={s.phase}>{SHORT[s.phase]}: finish by <b>{fmtDate(s.end)}</b> ({s.days} d)</li>)}
    </ul>
  );
  if (t.behind && t.arrival) {
    // Shipped: on its way — not late itself, but installation comes before it arrives.
    const use = async () => { setBusy(true); try { await onApply!(t.arrival!); } finally { setBusy(false); } };
    return (
      <div role="alert" className="flex flex-col gap-1.5 rounded-[6px] px-3 py-2 text-[12.5px]" style={RED}>
        <p className="m-0 font-semibold">Installation date missed: it arrives {fmtDate(t.arrival)}, {t.shortBy} day{t.shortBy === 1 ? '' : 's'} after installation {install}.</p>
        <p className="m-0">It has shipped, so the shipping step isn’t late — shipping always takes a month. Move the installation date, or tell the client.</p>
        {onApply && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button type="button" disabled={busy} onClick={() => void use()}
              className="flex h-7 items-center gap-1 rounded-[6px] border border-current px-2.5 text-[12px] font-semibold enabled:hover:brightness-95 disabled:opacity-50">
              {busy && <Loader2 size={12} className="animate-spin" aria-hidden />} Move installation to {fmtDate(t.arrival)}
            </button>
          </div>
        )}
      </div>
    );
  }
  if (t.behind && t.mode === 'flow') {
    // Would Priority (squeezing from today) still make the date?
    const prioMakesIt = !cardTimeline({ stage: t.stage, start: t.start, installDate: t.installDate, stepSince: t.stepSince, setting: { ...t.setting, priority: true } }).shortBy;
    const use = async () => { setBusy(true); try { await onApply!(t.projection!); } finally { setBusy(false); } };
    return (
      <div role="alert" className="flex flex-col gap-1.5 rounded-[6px] px-3 py-2 text-[12.5px]" style={RED}>
        <p className="m-0 font-semibold">Behind the plan to installation {install} — this project is late.</p>
        {t.projection ? (
          <>
            <p className="m-0">At the standard times from today the steps slip and installation moves to <b>{fmtDate(t.projection)}</b>:</p>
            {finishBy}
            {onApply ? (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button type="button" disabled={busy} onClick={() => void use()}
                  className="flex h-7 items-center gap-1 rounded-[6px] border border-current px-2.5 text-[12px] font-semibold enabled:hover:brightness-95 disabled:opacity-50">
                  {busy && <Loader2 size={12} className="animate-spin" aria-hidden />} Move installation to {fmtDate(t.projection)}
                </button>
                {prioMakesIt && <span className="text-[11.5px]">Or make it Priority to keep {install} with squeezed steps.</span>}
              </div>
            ) : <p className="m-0 text-[11.5px]">Ask someone who can set installation dates to move it{prioMakesIt ? `, or make it Priority to keep ${install}` : ''}.</p>}
          </>
        ) : <p className="m-0">The current step is past its date.</p>}
      </div>
    );
  }
  if (t.behind) {
    return (
      <div role="alert" className="flex flex-col gap-1.5 rounded-[6px] px-3 py-2 text-[12.5px]" style={RED}>
        <p className="m-0 font-semibold">Priority — behind the plan. Installation stays {install}: catch-up plan from today.</p>
        {finishBy}
        {t.shortBy
          ? <p className="m-0 font-semibold">Even at a day per step, shipping (always a month) ends {t.shortBy} day{t.shortBy === 1 ? '' : 's'} after {install}. The date can’t be kept as things stand: change it on the card or turn Priority off.</p>
          : t.belowMin && <p className="m-0">Below the shortest times — it needs extra hands or overtime to make it.</p>}
      </div>
    );
  }
  if (t.status === 'no_date') {
    return <p className="m-0 rounded-[6px] px-3 py-1.5 text-[12px]" style={GREY}>No installation date: the standard times are shown. Set the date on the card — every step is planned back from it.</p>;
  }
  if (t.mode === 'priority' && (t.tight || t.belowMin)) {
    return (
      <div className="flex flex-col gap-1 rounded-[6px] px-3 py-2 text-[12.5px]" style={AMBER}>
        <p className="m-0 font-semibold">Squeezed to make installation {install}:</p>
        {finishBy}
        {t.belowMin && <p className="m-0">Below the shortest times — it needs extra hands or overtime.</p>}
      </div>
    );
  }
  return null;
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
function SetDeadline({ item, base, saved, onApply, onClose, onSaved }: {
  item: BoardCardItem; base: CardTimelineInput; saved: TimelineSetting; onApply?: (date: string) => Promise<void>;
  onClose: () => void; onSaved: (s: TimelineSetting) => void;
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

  /** A "done by" date picked for a step: its days run from its start to that date. The steps
   *  before it keep the days they have now, so its start (and the date picked) stays put. */
  const setEnd = (phase: TimelinePhase, date: string) => {
    const plan = t.plan;
    if (!plan || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const i = plan.findIndex(s => s.phase === phase);
    const step = plan[i];
    const n = daysBetween(step.start, date);
    if (n < 1) { toast.error(`Pick a date after ${fmtDate(step.start)} (the step starts then)`); return; }
    setSetting(s => {
      const days = { ...s.days };
      for (const prev of plan.slice(0, i)) if (!FIXED_PHASES.includes(prev.phase)) days[prev.phase] = days[prev.phase] ?? Math.max(1, prev.days);
      days[phase] = Math.min(n, MAX_DAYS);
      return { ...s, days };
    });
  };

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
          ? 'Priority: the installation date never moves. Shipped and Installation keep their month; the steps before share the time from Finalization, and when a step runs late the rest is squeezed from today. Leave a step empty to let the system work it out.'
          : 'Planned back from the installation date, from the day the project entered Finalization. Shipped and Installation keep their month. When a step runs late the steps slip and the system proposes the new installation date.'}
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
          <InstallWarning t={t} onApply={onApply} />
          {t.plan && <DeadlineLine t={t} />}
          {t.tight && !t.behind && t.mode === 'flow' && <p className="m-0 text-[12px]" style={{ color: 'var(--status-t7-fg)' }}>Less time than the standard steps need — the steps before Shipped are shortened.</p>}
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-2 text-[13px]">
            <span className="text-[12px] font-medium text-ui-text-secondary">Step</span>
            <span className="text-[12px] font-medium text-ui-text-secondary">Days</span>
            <span className="text-[12px] font-medium text-ui-text-secondary">Done by</span>
            {(t.plan ?? []).map(step => (
              <React.Fragment key={step.phase}>
                <span className="text-ui-body">{PHASE_LABEL[step.phase]}</span>
                {FIXED_PHASES.includes(step.phase) ? (
                  <span className="flex h-8 w-20 items-center px-2 text-[13px] text-ui-text-secondary" title="Always a month — can’t be shortened">{step.days} · fixed</span>
                ) : (
                  <input type="number" min={1} max={MAX_DAYS} inputMode="numeric" aria-label={`${PHASE_LABEL[step.phase]} days`}
                    value={setting.days[step.phase] ?? ''} placeholder={String(step.days)} onChange={e => setDays(step.phase, e.target.value)}
                    title={`Standard: ${STANDARD_DAYS[step.phase]} days · shortest: ${MIN_DAYS[step.phase]}`}
                    className="h-8 w-20 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2 text-[13px]" />
                )}
                {FIXED_PHASES.includes(step.phase) ? (
                  <span className="flex h-8 items-center px-2 text-ui-text-secondary">{fmtDate(step.end)}</span>
                ) : (
                  <DateInput type="date" aria-label={`${PHASE_LABEL[step.phase]} done by`} value={step.end} min={addDays(step.start, 1)}
                    onChange={e => setEnd(step.phase, e.target.value)}
                    title="Pick the date this step must be done by — its days follow"
                    className="h-8 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2 text-[13px]" />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
}
