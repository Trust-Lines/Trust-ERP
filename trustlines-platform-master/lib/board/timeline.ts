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
// before Shipped are shared out, squeezed, or given their own days.
//
// Every project is planned back from its installation date, from the day it entered Finalization:
// Installation starts on the date, Shipped is the month before, and the steps before Shipped share
// the time between Finalization and Shipped: each its standard time, and when the date is far the
// spare time goes mostly to Finalization (SPARE_WEIGHT); when tight they are squeezed.
//
// When the project falls behind that plan (a step past its date, or a date the steps can't fit):
//   • Default: the steps slip. What is left is worked out from today at the standard times, and
//     the card says when installation will really be — the proposed new installation date.
//   • Priority: the installation date never moves. What is left is squeezed into the time from
//     today to Shipped, so every step gets the date it must be finished by. If even a day per step
//     can't make it, the card says by how many days.
// Either way a late card is red.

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

/** The shortest a step can normally be done in (about half the standard). Below it = "needs extra hands". */
export const MIN_DAYS: Record<TimelinePhase, number> = {
  design_proposal: 7, msci: 4, technical: 4, production: 21, shipped: 30, installation: 30,
};

/** Never squeezed below these, even for a Priority date: production takes three weeks at least. */
export const FLOOR_DAYS: Partial<Record<TimelinePhase, number>> = { production: 21 };

/**
 * A far installation date: how the spare time beyond the standard times is spread. Most goes to
 * Finalization (design proposal, then MSCI — client decisions take the time); PO + PF and
 * Production get a little, so production still runs close to shipping.
 */
export const SPARE_WEIGHT: Partial<Record<TimelinePhase, number>> = {
  design_proposal: 40, msci: 30, technical: 15, production: 15,
};

/** Shipping and installation always take a month — nobody changes them. */
export const FIXED_PHASES: readonly TimelinePhase[] = ['shipped', 'installation'];

/** Before Shipped: the steps that share the time. */
const BEFORE_SHIPPED: TimelinePhase[] = ['design_proposal', 'msci', 'technical', 'production'];

/** The board step a card is in → the plan step whose end is its deadline (null = no deadline). */
export const STAGE_PHASE: Record<string, TimelinePhase | null> = {
  opportunity: null, active_opportunity: null, finalization: 'msci', technical: 'technical', to_production: 'production',
  in_production: 'production', partial_shipped: 'shipped', shipped: 'shipped', ready: null, installation: 'installation', completed: null,
};
/** Steps that count as "after Clients Opportunity" (a plan applies). */
export const PLANNED_STAGES = ['finalization', 'technical', 'to_production', 'in_production', 'partial_shipped', 'shipped', 'ready', 'installation'];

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
  /** yyyy-mm-dd the card entered the step it is in now (how much of that step is already used). */
  stepSince?: string | null;
}
export interface CardTimeline extends CardTimelineInput {
  mode: 'priority' | 'flow';
  /** The plan shown: from the installation date, or — when behind — the slipped / catch-up plan. */
  plan: PlanStep[] | null;
  /** The current step's deadline (in the plan shown). */
  due: string | null;
  daysLeft: number | null;
  status: TimelineStatus;
  /** Behind the plan from the installation date (the card is red). */
  behind: boolean;
  /** Steps squeezed below their standard times. */
  tight: boolean;
  /** Steps squeezed below their shortest times (needs extra hands / overtime). */
  belowMin: boolean;
  /** Default, behind: when installation will really be at the standard times (the proposed new date). */
  projection: string | null;
  /** Priority, behind: days the installation date is missed by even at one day per step. */
  shortBy: number | null;
  /** Shipped: when it arrives (a month after it left). Shipped is never late itself — only the
   *  installation date can be missed when this is after it. */
  arrival?: string | null;
}

const DAY = 86_400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
export const utcToday = () => new Date().toISOString().slice(0, 10);
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const later = (a: string, b: string) => (a > b ? a : b);

/** A PM's own days for a step, when valid (never for Shipped / Installation). */
export function customDays(setting: TimelineSetting | null | undefined, phase: TimelinePhase): number | null {
  if (FIXED_PHASES.includes(phase)) return null;
  const v = setting?.days?.[phase];
  if (!(typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_DAYS)) return null;
  return Math.max(v, FLOOR_DAYS[phase] ?? 1);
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

const stdOf = (setting: TimelineSetting, p: TimelinePhase) => customDays(setting, p) ?? STANDARD_DAYS[p];

/** No installation date: the standard (or the PM's) times one after another from the Finalization day. */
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
 * Share `total` days among `phases`: a PM's own days stay; the others get their standard share
 * (stretched or squeezed). Squeezed below the shortest times they shrink in proportion, never under
 * a day — so the sum can be more than `total` when even that doesn't fit.
 */
export function shareDays(total: number, phases: TimelinePhase[], setting: TimelineSetting): Map<TimelinePhase, number> {
  const out = new Map<TimelinePhase, number>();
  let flex = phases.filter(p => customDays(setting, p) === null);
  let left = total;
  for (const p of phases) { const c = customDays(setting, p); if (c !== null) { out.set(p, c); left -= c; } }
  // Shorter than the shortest times: working back from Shipped, the steps with a floor (Production,
  // three weeks) keep it, and only the earlier steps are squeezed into what is left.
  if (left < flex.reduce((n, p) => n + MIN_DAYS[p], 0)) {
    for (const p of flex) if (FLOOR_DAYS[p]) { out.set(p, FLOOR_DAYS[p]!); left -= FLOOR_DAYS[p]!; }
    flex = flex.filter(p => !FLOOR_DAYS[p]);
  }
  const std = flex.reduce((n, p) => n + STANDARD_DAYS[p], 0) || 1;
  const min = flex.reduce((n, p) => n + MIN_DAYS[p], 0) || 1;
  const spare = flex.reduce((n, p) => n + (SPARE_WEIGHT[p] ?? 0), 0) || 1;
  let given = 0;
  flex.forEach((p, i) => {
    let d: number;
    if (i === flex.length - 1) d = left - given;
    else if (left >= std) d = STANDARD_DAYS[p] + Math.round(((left - std) * (SPARE_WEIGHT[p] ?? 0)) / spare); // room to spare
    else if (left >= min) d = MIN_DAYS[p] + Math.round(((left - min) * (STANDARD_DAYS[p] - MIN_DAYS[p])) / (std - min || 1));
    else d = Math.round((Math.max(0, left) * MIN_DAYS[p]) / min);                          // below the shortest
    d = Math.max(1, d);
    out.set(p, d);
    given += d;
  });
  return out;
}

/** The steps before Shipped laid back from `end` with the given days. */
function layBack(phases: TimelinePhase[], days: Map<TimelinePhase, number>, end: string, setting: TimelineSetting): PlanStep[] {
  const out: PlanStep[] = [];
  let at = end;
  for (const p of [...phases].reverse()) {
    const d = days.get(p)!;
    out.unshift({ phase: p, start: addDays(at, -d), end: at, days: d, custom: customDays(setting, p) !== null });
    at = addDays(at, -d);
  }
  return out;
}

const shippedAndInstall = (shippedStart: string): PlanStep[] => {
  const install = addDays(shippedStart, STANDARD_DAYS.shipped);
  return [
    { phase: 'shipped', start: shippedStart, end: install, days: STANDARD_DAYS.shipped, custom: false },
    { phase: 'installation', start: install, end: addDays(install, STANDARD_DAYS.installation), days: STANDARD_DAYS.installation, custom: false },
  ];
};

/** The plan from the installation date: the steps before Shipped share Finalization → Shipped. */
export function planFromInstall(installDate: string, start: string, setting: TimelineSetting): { plan: PlanStep[]; tight: boolean; belowMin: boolean; fits: boolean } {
  const shippedStart = addDays(installDate, -STANDARD_DAYS.shipped);
  const window = daysBetween(start, shippedStart);
  const days = shareDays(window, BEFORE_SHIPPED, setting);
  const sum = BEFORE_SHIPPED.reduce((n, p) => n + days.get(p)!, 0);
  return {
    plan: [...layBack(BEFORE_SHIPPED, days, shippedStart, setting), ...shippedAndInstall(shippedStart)],
    tight: window < BEFORE_SHIPPED.reduce((n, p) => n + stdOf(setting, p), 0),
    belowMin: window < BEFORE_SHIPPED.reduce((n, p) => n + (customDays(setting, p) ?? MIN_DAYS[p]), 0),
    fits: sum <= window,
  };
}

/** A card's plan, its current deadline and whether it is late. */
export function cardTimeline(input: CardTimelineInput, today = utcToday()): CardTimeline {
  const { stage, setting } = input;
  const mode = setting.priority ? 'priority' : 'flow';
  const base: CardTimeline = {
    ...input, mode, plan: null, due: null, daysLeft: null, status: 'none',
    behind: false, tight: false, belowMin: false, projection: null, shortBy: null,
  };
  if (!PLANNED_STAGES.includes(stage)) return base;
  const start = isDay(input.start) ? input.start : today;
  const install = isDay(input.installDate) ? input.installDate : null;
  const phase = STAGE_PHASE[stage];
  const finish = (plan: PlanStep[], extra: Partial<CardTimeline>, forceLate: boolean): CardTimeline => {
    const due = phase ? plan.find(s => s.phase === phase)!.end : null;
    const daysLeft = due ? daysBetween(today, due) : null;
    const status: TimelineStatus = forceLate || (daysLeft !== null && daysLeft < 0) ? 'late'
      : daysLeft === null ? 'none' : daysLeft <= SOON_DAYS ? 'soon' : 'ok';
    return { ...base, ...extra, plan, due, daysLeft, status };
  };

  // No installation date: the standard times, and a request for the date.
  if (!install) {
    const t = finish(planForward(start, setting), {}, false);
    return t.status === 'late' && phase !== 'shipped' ? t : { ...t, status: phase || stage === 'ready' ? 'no_date' : t.status };
  }

  const fromInstall = planFromInstall(install, start, setting);
  const plan0 = fromInstall.plan;

  // Shipped: it has left — the step can't be late any more. It arrives a month after it left;
  // only when that is after the installation date is there a warning (the date is missed).
  if (phase === 'shipped') {
    const plannedLeave = plan0.find(s => s.phase === 'shipped')!.start;
    const left = isDay(input.stepSince) ? input.stepSince : (plannedLeave < today ? plannedLeave : today);
    const arrival = later(addDays(left, STANDARD_DAYS.shipped), today);
    const steps: PlanStep[] = [...plan0.slice(0, 4),
      { phase: 'shipped', start: left, end: arrival, days: daysBetween(left, arrival), custom: false },
      { phase: 'installation', start: arrival, end: addDays(arrival, STANDARD_DAYS.installation), days: STANDARD_DAYS.installation, custom: false }];
    const daysLeft = daysBetween(today, arrival);
    if (arrival <= install) {
      return { ...base, plan: steps, due: arrival, daysLeft, arrival, status: daysLeft <= SOON_DAYS ? 'soon' : 'ok' };
    }
    return { ...base, plan: steps, due: arrival, daysLeft, arrival, behind: true, status: 'late',
      projection: mode === 'flow' ? arrival : null, shortBy: daysBetween(install, arrival) };
  }
  const due0 = phase ? plan0.find(s => s.phase === phase)!.end : null;
  const behind = !fromInstall.fits
    || (due0 !== null && today > due0)
    || (stage === 'ready' && today > install)
    || (mode === 'flow' && fromInstall.belowMin);   // a date only extra hands could make: the flow slips
  if (!behind) return finish(plan0, { tight: fromInstall.tight, belowMin: fromInstall.belowMin }, false);

  const used = isDay(input.stepSince) ? Math.max(0, daysBetween(input.stepSince, today)) : 0;
  const idx = phase ? BEFORE_SHIPPED.indexOf(phase) : -1;
  const curStart = (p: TimelinePhase) => (isDay(input.stepSince) ? input.stepSince : later(plan0.find(s => s.phase === p)!.start, start));
  // The steps already behind it: what they really took, from the Finalization day to this step.
  const done = idx > 0
    ? layBack(BEFORE_SHIPPED.slice(0, idx), shareDays(daysBetween(start, curStart(BEFORE_SHIPPED[idx])), BEFORE_SHIPPED.slice(0, idx), setting), curStart(BEFORE_SHIPPED[idx]), setting)
    : [];

  if (mode === 'flow') {
    // The steps slip: what is left at the standard times from today → when installation really is.
    let steps: PlanStep[];
    if (idx >= 0) {
      const rest = BEFORE_SHIPPED.slice(idx);
      const cur = rest[0];
      const firstEnd = addDays(today, Math.max(1, stdOf(setting, cur) - used));
      steps = [{ phase: cur, start: curStart(cur), end: firstEnd, days: daysBetween(curStart(cur), firstEnd), custom: customDays(setting, cur) !== null }];
      let at = firstEnd;
      for (const p of rest.slice(1)) {
        const d = stdOf(setting, p);
        steps.push({ phase: p, start: at, end: addDays(at, d), days: d, custom: customDays(setting, p) !== null });
        at = addDays(at, d);
      }
      steps = [...done, ...steps, ...shippedAndInstall(at)];
    } else if (stage === 'ready') {
      const next = addDays(today, 1);
      steps = [...plan0.slice(0, 5), { phase: 'installation', start: next, end: addDays(next, STANDARD_DAYS.installation), days: STANDARD_DAYS.installation, custom: false }];
    } else {
      return finish(plan0, {}, true);   // installing: nothing to move
    }
    const projection = steps.find(s => s.phase === 'installation')!.start;
    return finish(steps, { behind: true, projection: projection > install ? projection : null }, true);
  }

  // Priority: the date stays. What is left is squeezed into today → Shipped.
  const shippedStart = addDays(install, -STANDARD_DAYS.shipped);
  if (idx < 0) {
    // Waiting to install / installing and past the date: only the days missed can be told.
    const missed = Math.max(0, daysBetween(install, today));
    return finish(plan0, { behind: true, shortBy: missed || null }, true);
  }
  const rest = BEFORE_SHIPPED.slice(idx);
  const room = daysBetween(today, shippedStart);
  const days = shareDays(room, rest, setting);
  const steps: PlanStep[] = [...done];
  let at = today;
  rest.forEach((p, i) => {
    const s = i === 0 ? curStart(p) : at;
    const end = addDays(at, days.get(p)!);
    steps.push({ phase: p, start: s, end, days: daysBetween(s, end), custom: customDays(setting, p) !== null });
    at = end;
  });
  const shipFrom = later(at, shippedStart);
  steps.push(...shippedAndInstall(shipFrom));
  const realInstall = steps.find(s => s.phase === 'installation')!.start;
  const minRest = rest.reduce((n, p) => n + (customDays(setting, p) ?? MIN_DAYS[p]), 0);
  return finish(steps, {
    behind: true,
    tight: true,
    belowMin: room < minRest,
    shortBy: realInstall > install ? daysBetween(install, realInstall) : null,
  }, true);
}

const md = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}`;

/** Short words for the card chip. */
export function timelineChip(t: CardTimeline | null | undefined): string | null {
  if (!t) return null;
  if (t.arrival) {
    if (t.behind) return `Install date missed · arrives ${md(t.arrival)}`;
    return t.status === 'soon' ? (t.daysLeft === 0 ? 'Arrives today' : `Arrives in ${t.daysLeft} day${t.daysLeft === 1 ? '' : 's'}`) : null;
  }
  if (t.behind) {
    if (t.mode === 'flow') return t.projection ? `Late · install ${md(t.projection)}` : 'Late';
    return t.shortBy ? `Install date at risk` : t.due ? `Late · catch up by ${md(t.due)}` : 'Late';
  }
  if (t.status === 'late') return `${-t.daysLeft!} day${t.daysLeft === -1 ? '' : 's'} late`;
  if (t.status === 'soon') return t.daysLeft === 0 ? 'Due today' : `Due in ${t.daysLeft} day${t.daysLeft === 1 ? '' : 's'}`;
  if (t.status === 'no_date') return 'Set install date';
  // Priority: always on the card — how long the current step has left.
  if (t.mode === 'priority' && t.daysLeft !== null) return `Due in ${t.daysLeft} days`;
  return null;
}
