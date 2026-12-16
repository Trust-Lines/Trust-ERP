// Dashboard stage deadlines (board_timelines, migration 176) — browser-safe: the board page works
// out every card's plan on the server, the card popup re-works it live while the PM edits days.
//
// After Clients Opportunity every project has a time per step:
//   Finalization            = Design proposal (2 weeks) + MSCI — Millwork, Shelving, Ceiling, Image (1 week)
//   Technical / PO + PF     = 1 week
//   To Production + Production In Progress = 1 month
//   Shipped                 = 1 month   (Ready For Installation has no time of its own)
//   Installation            = 1 month   → about 4 months in all.
//
// Two ways to lay them out:
//   • Priority (switched on per project): the standard times, counted from the day the project
//     entered Finalization.
//   • Default: counted back from the installation date — Installation starts on it, Shipped is the
//     month before, and the time between Finalization and Shipped is shared out among the earlier
//     steps in proportion to their standard times. No installation date → "set the date" warning.
// Either way a PM may give any step its own number of days.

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

/** Before Shipped: shared out in the default plan. */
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

/** What the board sends with a card: enough to work the plan out again in the browser. */
export interface CardTimelineInput {
  stage: string;
  /** yyyy-mm-dd the project entered Finalization (else the first day we saw it past Opportunity). */
  start: string | null;
  installDate: string | null;
  setting: TimelineSetting;
}
export interface CardTimeline extends CardTimelineInput {
  mode: 'priority' | 'install';
  plan: PlanStep[] | null;
  /** The current step's deadline. */
  due: string | null;
  daysLeft: number | null;
  status: TimelineStatus;
  /** Default plan: less time before Shipped than the standard times need. */
  tight: boolean;
}

const DAY = 86_400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
export const utcToday = () => new Date().toISOString().slice(0, 10);
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** A PM's own days for a step, when valid. */
export function customDays(setting: TimelineSetting | null | undefined, phase: TimelinePhase): number | null {
  const v = setting?.days?.[phase];
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_DAYS ? v : null;
}

/** Clean a days object from the browser / the database. */
export function cleanDays(raw: unknown): Partial<Record<TimelinePhase, number>> {
  const out: Partial<Record<TimelinePhase, number>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const p of TIMELINE_PHASES) {
    const v = Number((raw as Record<string, unknown>)[p]);
    if (Number.isInteger(v) && v >= 1 && v <= MAX_DAYS) out[p] = v;
  }
  return out;
}

/** Priority: standard (or the PM's) times one after another from the Finalization day. */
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

/** Default: back from the installation date; the steps before Shipped share the time left. */
export function planFromInstall(installDate: string, start: string, setting: TimelineSetting): { plan: PlanStep[]; tight: boolean } {
  const instDays = customDays(setting, 'installation') ?? STANDARD_DAYS.installation;
  const shipDays = customDays(setting, 'shipped') ?? STANDARD_DAYS.shipped;
  const shippedStart = addDays(installDate, -shipDays);
  const window = Math.max(0, daysBetween(start, shippedStart));

  const fixed = BEFORE_SHIPPED.filter(p => customDays(setting, p) !== null);
  const flex = BEFORE_SHIPPED.filter(p => customDays(setting, p) === null);
  const fixedSum = fixed.reduce((n, p) => n + customDays(setting, p)!, 0);
  const flexStd = flex.reduce((n, p) => n + STANDARD_DAYS[p], 0);
  const left = Math.max(0, window - fixedSum);
  const share = new Map<TimelinePhase, number>();
  let given = 0;
  flex.forEach((p, i) => {
    // The last flexible step takes the rounding rest, so the steps meet Shipped exactly.
    const d = i === flex.length - 1 ? Math.max(0, left - given) : Math.max(0, Math.round((left * STANDARD_DAYS[p]) / flexStd));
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
    { phase: 'shipped', start: shippedStart, end: installDate, days: shipDays, custom: customDays(setting, 'shipped') !== null },
    { phase: 'installation', start: installDate, end: addDays(installDate, instDays), days: instDays, custom: customDays(setting, 'installation') !== null },
  ];
  const stdBefore = BEFORE_SHIPPED.reduce((n, p) => n + STANDARD_DAYS[p], 0);
  return { plan, tight: window < stdBefore };
}

/** A card's plan, its current deadline and whether it is late. */
export function cardTimeline(input: CardTimelineInput, today = utcToday()): CardTimeline {
  const { stage, setting } = input;
  const mode = setting.priority ? 'priority' : 'install';
  const base: CardTimeline = { ...input, mode, plan: null, due: null, daysLeft: null, status: 'none', tight: false };
  if (!PLANNED_STAGES.includes(stage)) return base;
  const start = isDay(input.start) ? input.start : today;

  let plan: PlanStep[];
  let tight = false;
  if (mode === 'priority') {
    plan = planForward(start, setting);
  } else {
    if (!isDay(input.installDate)) return { ...base, status: STAGE_PHASE[stage] ? 'no_date' : 'none' };
    ({ plan, tight } = planFromInstall(input.installDate, start, setting));
  }
  const phase = STAGE_PHASE[stage];
  const due = phase ? plan.find(s => s.phase === phase)!.end : null;
  const daysLeft = due ? daysBetween(today, due) : null;
  const status: TimelineStatus = daysLeft === null ? 'none' : daysLeft < 0 ? 'late' : daysLeft <= SOON_DAYS ? 'soon' : 'ok';
  return { ...base, plan, due, daysLeft, status, tight };
}

/** Short words for the card chip. */
export function timelineChip(t: CardTimeline | null | undefined): string | null {
  if (!t) return null;
  if (t.status === 'late') return `${-t.daysLeft!} day${t.daysLeft === -1 ? '' : 's'} late`;
  if (t.status === 'soon') return t.daysLeft === 0 ? 'Due today' : `Due in ${t.daysLeft} day${t.daysLeft === 1 ? '' : 's'}`;
  if (t.status === 'no_date') return 'Set install date';
  return null;
}
