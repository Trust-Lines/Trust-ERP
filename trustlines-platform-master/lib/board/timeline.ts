// Dashboard stage deadlines (board_timelines, migration 176) — browser-safe: the board page works
// out every card's plan on the server, the card popup re-works it live while the PM edits days.
//
// After Clients Opportunity every project has a time per step:
//   Finalization            = Design proposal (2 weeks) + MSCI — Millwork, Shelving, Ceiling, Image (1 week)
//   Technical / PO + PF     = 1 week
//   To Production + Production In Progress = 1 month
//   Shipped                 = 1 month   (Ready For Installation has no time of its own)
//   Installation            = 1 month   → about 4 months in all.
// Shipped and Installation always take a month: shipping can't be made shorter. Only the steps
// before Shipped can be squeezed or given their own days.
//
// Two ways to lay them out:
//   • Default ("let it flow"): the standard times one after another from the day the project
//     entered Finalization. The card's installation date doesn't move the plan; when the flow
//     reaches installation after it, the card says so.
//   • Priority (switched on per project): locked to the installation date — it must not slip.
//     Installation starts on the date, Shipped is the month before, and the steps before Shipped
//     share the time between Finalization and Shipped (never below their shortest times). Every
//     step that runs over its share is late.
// When the installation date can't be made even with the shortest times, nothing is squeezed to
// zero days: the card turns red and the system proposes the earliest date it can make.

export const TIMELINE_PHASES = ['design_proposal', 'msci', 'technical', 'production', 'shipped', 'installation'] as const;
export type TimelinePhase = (typeof TIMELINE_PHASES)[number];

export const PHASE_LABEL: Record<TimelinePhase, string> = {
  design_proposal: 'Finalization · Design proposal',
  msci: 'Finalization · MSCI (Millwork, Shelving, Ceiling, Image)',
  technical: 'Technical / PO + PF',
  production: 'To Production + Production In Progress',
  shipped: 'Shipped',
  installation: 'Installation',
};

export const STANDARD_DAYS: Record<TimelinePhase, number> = {
  design_proposal: 14, msci: 7, technical: 7, production: 30, shipped: 30, installation: 30,
};

/** The shortest a step can be squeezed to for a Priority date (about half the standard). */
export const MIN_DAYS: Record<TimelinePhase, number> = {
  design_proposal: 7, msci: 4, technical: 4, production: 15, shipped: 30, installation: 30,
};

/** Shipping and installation always take a month — nobody changes them. */
export const FIXED_PHASES: readonly TimelinePhase[] = ['shipped', 'installation'];

/** Before Shipped: shared out in the Priority plan. */
const BEFORE_SHIPPED: TimelinePhase[] = ['design_proposal', 'msci', 'technical', 'production'];

/** The board step a card is in → the plan step whose end is its deadline (null = no deadline). */
export const STAGE_PHASE: Record<string, TimelinePhase | null> = {
  opportunity: null, finalization: 'msci', technical: 'technical', to_production: 'production',
  in_production: 'production', shipped: 'shipped', ready: null, installation: 'installation', completed: null,
};
/** Steps that count as "after Clients Opportunity" (a plan applies). */
export const PLANNED_STAGES = ['finalization', 'technical', 'to_production', 'in_production', 'shipped', 'ready', 'installation'];

/** Roles-page switch: make a project Priority and change its step times. GM + T-Lines PM until set. */
export const BOARD_TIMELINE_KEY = 'edit.board_timeline';

/** Days left at or under this → "due soon". */
export const SOON_DAYS = 3;
export const MAX_DAYS = 365;

export interface TimelineSetting { priority: boolean; days: Partial<Record<TimelinePhase, number>> }
export interface PlanStep { phase: TimelinePhase; start: string; end: string; days: number; custom: boolean }
export type TimelineStatus = 'late' | 'soon' | 'ok' | 'no_date' | 'none';

/** The installation date can't be made: the dates the system proposes instead. */
export interface InstallProposal {
  /** The earliest it can make, with the shortest step times. */
  fastest: string;
  /** With the standard step times. */
  standard: string;
}

/** What the board sends with a card: enough to work the plan out again in the browser. */
export interface CardTimelineInput {
  stage: string;
  /** yyyy-mm-dd the project entered Finalization (else the first day we saw it past Opportunity). */
  start: string | null;
  installDate: string | null;
  setting: TimelineSetting;
  /** yyyy-mm-dd the card entered the step it is in now (how much of that step is already used). */
  stepSince?: string | null;
}
export interface CardTimeline extends CardTimelineInput {
  mode: 'priority' | 'flow';
  plan: PlanStep[] | null;
  /** The current step's deadline. */
  due: string | null;
  daysLeft: number | null;
  status: TimelineStatus;
  /** Priority plan: less time before Shipped than the standard times need (steps shortened). */
  tight: boolean;
  /** The card's installation date can't be made (the card is red), and the dates proposed instead. */
  impossible: InstallProposal | null;
  /** Default plan: the standard flow reaches installation after the card's date (Priority can still make it). */
  flowAfterInstall: string | null;
}

const DAY = 86_400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
export const utcToday = () => new Date().toISOString().slice(0, 10);
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** A PM's own days for a step, when valid (never for Shipped / Installation). */
export function customDays(setting: TimelineSetting | null | undefined, phase: TimelinePhase): number | null {
  if (FIXED_PHASES.includes(phase)) return null;
  const v = setting?.days?.[phase];
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_DAYS ? v : null;
}

/** Clean a days object from the browser / the database. */
export function cleanDays(raw: unknown): Partial<Record<TimelinePhase, number>> {
  const out: Partial<Record<TimelinePhase, number>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const p of TIMELINE_PHASES) {
    if (FIXED_PHASES.includes(p)) continue;
    const v = Number((raw as Record<string, unknown>)[p]);
    if (Number.isInteger(v) && v >= 1 && v <= MAX_DAYS) out[p] = v;
  }
  return out;
}

/** Default: standard (or the PM's) times one after another from the Finalization day. */
export function planForward(start: string, setting: TimelineSetting): PlanStep[] {
  let at = start;
  return TIMELINE_PHASES.map(phase => {
    const custom = customDays(setting, phase);
    const days = custom ?? STANDARD_DAYS[phase];
    const step = { phase, start: at, end: addDays(at, days), days, custom: custom !== null };
    at = step.end;
    return step;
  });
}

/**
 * Priority: back from the installation date. Installation and Shipped get their month; the steps
 * before Shipped share the time left, each at least its shortest time. Null when even the
 * shortest times don't fit.
 */
export function planFromInstall(installDate: string, start: string, setting: TimelineSetting): { plan: PlanStep[]; tight: boolean } | null {
  const shipDays = STANDARD_DAYS.shipped;
  const instDays = STANDARD_DAYS.installation;
  const shippedStart = addDays(installDate, -shipDays);
  const window = daysBetween(start, shippedStart);

  const flex = BEFORE_SHIPPED.filter(p => customDays(setting, p) === null);
  const fixedSum = BEFORE_SHIPPED.reduce((n, p) => n + (customDays(setting, p) ?? 0), 0);
  const minSum = flex.reduce((n, p) => n + MIN_DAYS[p], 0);
  const left = window - fixedSum;
  if (left < minSum) return null;

  // Each flexible step gets its shortest time plus a part of the rest, in proportion to how much
  // longer its standard time is; the last takes the rounding rest so the steps meet Shipped.
  const extra = left - minSum;
  const weight = flex.reduce((n, p) => n + (STANDARD_DAYS[p] - MIN_DAYS[p]), 0) || 1;
  const share = new Map<TimelinePhase, number>();
  let given = 0;
  flex.forEach((p, i) => {
    const d = i === flex.length - 1
      ? left - given
      : MIN_DAYS[p] + Math.round((extra * (STANDARD_DAYS[p] - MIN_DAYS[p])) / weight);
    share.set(p, d);
    given += d;
  });

  // Laid out backwards from the start of Shipped.
  const before: PlanStep[] = [];
  let end = shippedStart;
  for (const p of [...BEFORE_SHIPPED].reverse()) {
    const custom = customDays(setting, p);
    const days = custom ?? share.get(p) ?? 0;
    before.unshift({ phase: p, start: addDays(end, -days), end, days, custom: custom !== null });
    end = addDays(end, -days);
  }
  const plan: PlanStep[] = [
    ...before,
    { phase: 'shipped', start: shippedStart, end: installDate, days: shipDays, custom: false },
    { phase: 'installation', start: installDate, end: addDays(installDate, instDays), days: instDays, custom: false },
  ];
  const stdBefore = BEFORE_SHIPPED.reduce((n, p) => n + (customDays(setting, p) ?? STANDARD_DAYS[p]), 0);
  return { plan, tight: window < stdBefore };
}

/**
 * The earliest installation date that can still be made: what is left of the step the card is in
 * now plus the steps after it (shortest or standard times), and never earlier than the whole
 * chain from the Finalization day allows.
 */
export function earliestInstall(input: CardTimelineInput, today: string, times: 'min' | 'standard'): string {
  const { stage, setting } = input;
  const start = isDay(input.start) ? input.start : today;
  const days = (p: TimelinePhase) => customDays(setting, p) ?? (times === 'min' ? MIN_DAYS[p] : STANDARD_DAYS[p]);
  const phase = STAGE_PHASE[stage];
  const beforeInstall = TIMELINE_PHASES.filter(p => p !== 'installation');
  let rest = 0;
  if (phase && phase !== 'installation') {
    const idx = beforeInstall.indexOf(phase);
    const used = isDay(input.stepSince) ? Math.max(0, daysBetween(input.stepSince, today)) : 0;
    rest = Math.max(0, days(phase) - used) + beforeInstall.slice(idx + 1).reduce((n, p) => n + days(p), 0);
  }
  const fromToday = addDays(today, rest);
  const fromStart = addDays(start, beforeInstall.reduce((n, p) => n + days(p), 0));
  return fromToday > fromStart ? fromToday : fromStart;
}

/** A card's plan, its current deadline and whether it is late. */
export function cardTimeline(input: CardTimelineInput, today = utcToday()): CardTimeline {
  const { stage, setting } = input;
  const mode = setting.priority ? 'priority' : 'flow';
  const base: CardTimeline = { ...input, mode, plan: null, due: null, daysLeft: null, status: 'none', tight: false, impossible: null, flowAfterInstall: null };
  if (!PLANNED_STAGES.includes(stage)) return base;
  const start = isDay(input.start) ? input.start : today;
  const install = isDay(input.installDate) ? input.installDate : null;

  // Can the card's installation date still be made, even with the shortest step times?
  let impossible: InstallProposal | null = null;
  if (install && stage !== 'installation') {
    const fastest = earliestInstall(input, today, 'min');
    if (fastest > install) impossible = { fastest, standard: earliestInstall(input, today, 'standard') };
  }

  let plan: PlanStep[];
  let tight = false;
  let flowAfterInstall: string | null = null;
  if (mode === 'priority') {
    if (!install) return { ...base, status: STAGE_PHASE[stage] ? 'no_date' : 'none' };
    const fit = impossible ? null : planFromInstall(install, start, setting);
    if (fit) ({ plan, tight } = fit);
    else plan = planForward(start, setting);   // the honest standard plan, beside the red warning
  } else {
    plan = planForward(start, setting);
    const flowInstall = plan.find(s => s.phase === 'installation')!.start;
    if (install && !impossible && flowInstall > install) flowAfterInstall = flowInstall;
  }
  const phase = STAGE_PHASE[stage];
  const due = phase ? plan.find(s => s.phase === phase)!.end : null;
  const daysLeft = due ? daysBetween(today, due) : null;
  let status: TimelineStatus = daysLeft === null ? 'none' : daysLeft < 0 ? 'late' : daysLeft <= SOON_DAYS ? 'soon' : 'ok';
  if (impossible) status = 'late';
  return { ...base, plan, due, daysLeft, status, tight, impossible, flowAfterInstall };
}

/** Short words for the card chip. */
export function timelineChip(t: CardTimeline | null | undefined): string | null {
  if (!t) return null;
  if (t.impossible) return 'Install date at risk';
  if (t.status === 'late') return `${-t.daysLeft!} day${t.daysLeft === -1 ? '' : 's'} late`;
  if (t.status === 'soon') return t.daysLeft === 0 ? 'Due today' : `Due in ${t.daysLeft} day${t.daysLeft === 1 ? '' : 's'}`;
  if (t.status === 'no_date') return 'Set install date';
  return null;
}
