'use client';

import * as React from 'react';
import { AlarmClock, CalendarX, ChevronDown, ChevronRight, Flag } from 'lucide-react';
import { BOARD_STAGE_LABEL, isBoardStage } from '@/lib/board/stageOverride';
import { PHASE_LABEL, STAGE_PHASE, timelineChip, type CardTimeline } from '@/lib/board/timeline';
import { isoDateToDMY as fmtDate } from '@/lib/formatters';
import type { BoardCardItem, BoardColumn, BoardSection } from './BranchBoard';

// Dashboard stage deadlines (lib/board/timeline.ts): the warning chip on a card, and the strip at
// the top of the board listing this viewer's projects that should already be in their next step,
// are due soon, or have no installation date to plan from.

const TONE = {
  late: { background: 'var(--status-t10-bg)', color: 'var(--status-t10-fg)' },
  soon: { background: 'var(--status-t7-bg)', color: 'var(--status-t7-fg)' },
  no_date: { background: 'var(--ui-hover-bg)', color: 'var(--ui-text-secondary)' },
} as const;

/** Card chips: Priority, and late / due soon / no installation date. */
export function DeadlineChips({ timeline }: { timeline?: CardTimeline | null }) {
  if (!timeline) return null;
  const words = timelineChip(timeline);
  const tone = timeline.status === 'late' || timeline.status === 'soon' || timeline.status === 'no_date' ? TONE[timeline.status] : TONE.no_date;
  if (!timeline.setting.priority && !words) return null;
  return (
    <span className="flex shrink-0 gap-1 whitespace-nowrap">
      {timeline.setting.priority && (
        <span className="inline-flex h-4 items-center gap-0.5 rounded-full border border-current px-1.5 text-[10px] font-semibold leading-none" title="Priority: the installation date never moves — the steps are squeezed to make it">
          <Flag size={9} aria-hidden /> Priority
        </span>
      )}
      {words && tone && (
        <span className="inline-flex h-4 items-center gap-0.5 rounded-full px-1.5 text-[10px] font-semibold leading-none" style={tone} title={deadlineHint(timeline)}>
          {timeline.status === 'no_date' ? <CalendarX size={9} aria-hidden /> : <AlarmClock size={9} aria-hidden />} {words}
        </span>
      )}
    </span>
  );
}

function deadlineHint(t: CardTimeline): string {
  if (t.status === 'no_date') return 'No installation date: set it on the card so the steps can be planned back from it.';
  if (t.arrival) return t.behind
    ? `Shipped — it can’t be late any more, but it arrives ${fmtDate(t.arrival)}: ${t.shortBy} day${t.shortBy === 1 ? '' : 's'} after installation ${fmtDate(t.installDate!)}.`
    : `Shipped — arrives ${fmtDate(t.arrival)}, before installation ${fmtDate(t.installDate!)}.`;
  if (t.behind && t.mode === 'flow') return `Behind the plan to installation ${fmtDate(t.installDate!)}.${t.projection ? ` At the standard times installation moves to ${fmtDate(t.projection)}.` : ''}`;
  if (t.behind) return t.shortBy
    ? `Priority: installation ${fmtDate(t.installDate!)} is missed by ${t.shortBy} days even at a day per step.`
    : `Priority: behind — catch-up plan to keep installation ${fmtDate(t.installDate!)}; current step due ${t.due ? fmtDate(t.due) : ''}.`;
  const phase = STAGE_PHASE[t.stage];
  const step = phase ? PHASE_LABEL[phase] : '';
  const next = t.status === 'late' ? 'It should be in the next step by now.' : 'It should move to the next step by then.';
  return `${step} due ${t.due ? fmtDate(t.due) : ''} (${t.mode === 'priority' ? 'Priority: installation date fixed' : 'planned back from the installation date'}). ${next}`;
}

interface Found { item: BoardCardItem; section: BoardSection; t: CardTimeline }

/** Top of the board: the viewer's late / due soon projects, and how many have no installation date. */
export function DeadlineStrip({ columns, onOpen }: { columns: BoardColumn[]; onOpen: (item: BoardCardItem, section: BoardSection) => void }) {
  const [open, setOpen] = React.useState(false);
  const [showNoDate, setShowNoDate] = React.useState(false);
  const found = React.useMemo(() => {
    const seen = new Set<string>();
    const out: Found[] = [];
    for (const c of columns) for (const s of c.sections) for (const item of s.items) {
      const t = item.timeline;
      if (!t || (t.status !== 'late' && t.status !== 'soon' && t.status !== 'no_date')) continue;
      // One line per project, though its cards may sit in several columns.
      const k = item.projectNo ? `no:${item.projectNo}` : `${item.kind}:${item.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ item, section: s, t });
    }
    return out;
  }, [columns]);
  const late = found.filter(f => f.t.status === 'late').sort((a, b) => a.t.daysLeft! - b.t.daysLeft!);
  const soon = found.filter(f => f.t.status === 'soon').sort((a, b) => a.t.daysLeft! - b.t.daysLeft!);
  const noDate = found.filter(f => f.t.status === 'no_date');
  if (!found.length) return null;

  const row = (f: Found) => (
    <li key={`${f.item.kind}:${f.item.id}`}>
      <button type="button" onClick={() => onOpen(f.item, f.section)}
        className="flex w-full flex-wrap items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[13px] hover:bg-ui-hover-bg">
        <span className="inline-flex h-5 items-center rounded-full px-2 text-[11px] font-semibold" style={TONE[f.t.status as keyof typeof TONE]}>{timelineChip(f.t)}</span>
        <span className="font-semibold text-ui-heading">{f.item.projectNo ? `#${f.item.projectNo} ` : ''}{f.item.title}</span>
        <span className="text-ui-text-secondary">{isBoardStage(f.t.stage) ? BOARD_STAGE_LABEL[f.t.stage] : f.t.stage}{f.t.due ? ` · due ${fmtDate(f.t.due)}` : ''}</span>
        {f.t.setting.priority && <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-ui-text-secondary"><Flag size={11} aria-hidden /> Priority</span>}
      </button>
    </li>
  );

  return (
    <section aria-label="Stage deadlines" className="rounded-[8px] border border-ui-divider bg-ui-surface">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-3 px-3 py-2 text-left text-[13px] font-medium text-ui-body">
        {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
        <AlarmClock size={16} aria-hidden />
        <span className="font-semibold text-ui-heading">Stage deadlines</span>
        {late.length > 0 && <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={TONE.late}>{late.length} late — should be in the next step</span>}
        {soon.length > 0 && <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={TONE.soon}>{soon.length} due soon</span>}
        {noDate.length > 0 && <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={TONE.no_date}>{noDate.length} without installation date</span>}
      </button>
      {open && (
        <div className="flex flex-col gap-1 border-t border-ui-divider px-2 py-2">
          {(late.length > 0 || soon.length > 0) && <ul className="m-0 flex list-none flex-col p-0">{late.map(row)}{soon.map(row)}</ul>}
          {noDate.length > 0 && (
            <>
              <button type="button" onClick={() => setShowNoDate(v => !v)} className="flex items-center gap-1 px-2 py-1 text-left text-[12px] font-medium text-ui-text-secondary hover:text-ui-heading">
                {showNoDate ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                {noDate.length} without an installation date — their steps can’t be planned until it is set
              </button>
              {showNoDate && <ul className="m-0 flex list-none flex-col p-0">{noDate.map(row)}</ul>}
            </>
          )}
        </div>
      )}
    </section>
  );
}
