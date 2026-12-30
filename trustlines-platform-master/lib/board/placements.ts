// A Sales deal put on the T-Lines board as its own card (board_deal_placements, migration 197).
//
// One job = one card, by the deal: "12P-G", "12P-W", "12P-R" and "12P-W-ST2" are four jobs of one
// client and four cards, each in its own stage — the board's usual "one card per number" rule does
// not merge them. A placement may take over Trust System projects (exact Trust project numbers) and
// installation plan rows of the job: their cards leave the board and this card stands for them.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { isBoardStage, type BoardStage } from '@/lib/board/stageOverride';

export const BOARD_PLACEMENT_KEY = 'edit.board_placement';
/** READY TO START and DEAL CLOSED: the deals the dashboard asks about. */
// The dashboard's "New won deals" button (next to Print) lists these.
export const PROMPT_STAGES = ['sales_accepted', 'closed_won'] as const;
export const PROMPT_STAGE_LABEL: Record<string, string> = { sales_accepted: 'Ready to start', closed_won: 'Deal closed' };
/** A board code: letters, digits, dashes — "12P-W-ST2", "490", "T1-ST3". */
export const PLACEMENT_CODE_RE = /^[0-9A-Z][0-9A-Z-]{0,23}$/;

export type DealKind = 'opportunity' | 'potential';

export interface Placement {
  id: string;
  dealKind: DealKind;
  dealId: string;
  decision: 'placed' | 'dismissed';
  code: string | null;
  stage: BoardStage | null;
  trustProjectNos: string[];
  installIds: string[];
  note: string | null;
  placedBy: string | null;
  placedAt: string;
}

/** "#12p-w st2 " → "12P-W-ST2". Null when nothing usable is left. */
export function cleanPlacementCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^#+/, '').toUpperCase().replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return PLACEMENT_CODE_RE.test(s) ? s : null;
}

export function rowToPlacement(r: any): Placement | null {
  if (!r?.id || (r.deal_kind !== 'opportunity' && r.deal_kind !== 'potential')) return null;
  const decision = r.decision === 'dismissed' ? 'dismissed' : 'placed';
  const stage = isBoardStage(r.stage) ? r.stage : null;
  if (decision === 'placed' && (!stage || !r.code)) return null;
  return {
    id: r.id, dealKind: r.deal_kind, dealId: r.deal_id, decision, code: r.code ?? null, stage,
    trustProjectNos: Array.isArray(r.trust_project_nos) ? r.trust_project_nos.map(String) : [],
    installIds: Array.isArray(r.install_ids) ? r.install_ids.map(String) : [],
    note: r.note ?? null, placedBy: r.placed_by ?? null, placedAt: r.placed_at,
  };
}

export const PLACEMENT_COLS = 'id, deal_kind, deal_id, decision, code, stage, trust_project_nos, install_ids, note, placed_by, placed_at';

/** Every placement and dismissal. Empty (missing: true) before migration 197. */
export async function loadPlacements(admin: any): Promise<{ list: Placement[]; missing: boolean }> {
  try {
    const { data, error } = await admin.from('board_deal_placements').select(PLACEMENT_COLS).limit(5000);
    if (error) return { list: [], missing: true };
    return { list: ((data ?? []) as any[]).map(rowToPlacement).filter((p): p is Placement => !!p), missing: false };
  } catch { return { list: [], missing: true }; }
}

export const tableMissingMsg = 'Run migration 197_board_deal_placements.sql in Supabase first.';

interface Card { id: string; kind: string; projectNo?: string | null }
interface Section<C> { key: string; items: C[] }

/** A placement's card, ready to drop in: its column (by index) and stage. */
export interface PlacedCard<C> { placement: Placement; col: number; item: C }

/**
 * Puts each placed deal on the board as its own card. First every card it takes over leaves: the
 * Trust System cards of its Trust project numbers (shipped parts too), its installation plan rows'
 * cards (by id) and the deal's own card. Then its card goes into its column, in its stage. Pure.
 */
export function applyPlacements<C extends Card, Col extends { sections: Section<C>[] }>(columns: Col[], placed: PlacedCard<C>[]): Col[] {
  if (!placed.length) return columns;
  const trustNos = new Set(placed.flatMap(p => p.placement.trustProjectNos.map(n => n.toUpperCase())));
  const ids = new Set(placed.flatMap(p => [...p.placement.installIds, p.placement.dealId]));
  const gone = (i: C) => ids.has(i.id) || (i.kind === 'trust' && !!i.projectNo && trustNos.has(i.projectNo.toUpperCase()));
  return columns.map((c, ci) => ({
    ...c,
    sections: c.sections.map(s => {
      const add = placed.filter(p => p.col === ci && p.placement.stage === s.key).map(p => p.item);
      const rest = s.items.filter(i => !gone(i));
      return add.length || rest.length !== s.items.length ? { ...s, items: [...add, ...rest] } : s;
    }),
  }));
}

/** The deals the dashboard asks about: moved to Ready to start / Deal closed and not decided yet. */
export function pendingPrompts<D extends { id: string }>(deals: D[], decided: Placement[]): D[] {
  const done = new Set(decided.filter(p => p.dealKind === 'opportunity').map(p => p.dealId));
  return deals.filter(d => !done.has(d.id));
}

const PREFIX_RE = /^(ST|PS|DS)(NE|SE|NW|W|HQ|TC)?\s*/i;
/** The job's number as written anywhere: "#490", "STNE490", "STNE 490", "490" → "490". Null when empty. */
export function jobKey(raw: string | null | undefined): string | null {
  const s = String(raw ?? '').trim().replace(/^#+\s*/, '');
  return cleanPlacementCode(s.replace(PREFIX_RE, '')) ?? cleanPlacementCode(s);
}

/**
 * Deals whose job is on the board already as an open Trust project card (exact number; Trust's
 * leading "P" ignored: P12P-R = 12P-R): the New won deals list skips them. Pure.
 */
export function notOnBoardYet<D extends { external_project_code?: string | null }>(deals: D[], trustNos: (string | null | undefined)[]): D[] {
  const keys = new Set<string>();
  for (const n of trustNos) {
    const k = jobKey(n); if (k) keys.add(k);
    const p = jobKey(String(n ?? '').trim().replace(/^P(?=\d)/i, '')); if (p) keys.add(p);
  }
  return deals.filter(d => { const k = jobKey(d.external_project_code); return !k || !keys.has(k); });
}

/** Same job by its number: the Add-to-board window ticks these by itself (names are never changed). */
export const sameJob = (a: string | null | undefined, b: string | null | undefined) => {
  const x = jobKey(a), y = jobKey(b);
  return !!x && x === y;
};

/**
 * The stage a placed job most likely is in, from what was linked to it:
 *   plan rows all Completed → Completed; a row started (In Progress / Delayed / On Hold, or its start
 *   day reached) → Installation; Trust projects all finished → Ready For Installation;
 *   else Clients Opportunity for a Ready-to-start deal, Finalization for a closed one. Pure.
 */
export function guessPlacementStage(input: {
  dealStage: string; today: string;
  trust: { status: string | null }[];
  installs: { status: string | null; plannedStart: string | null }[];
}): BoardStage {
  const { installs, trust } = input;
  if (installs.length && installs.every(i => i.status === 'Completed')) return 'completed';
  if (installs.some(i => i.status !== 'Completed' && (['In Progress', 'Delayed', 'On Hold'].includes(i.status ?? '') || (!!i.plannedStart && i.plannedStart <= input.today)))) return 'installation';
  if (trust.length && trust.every(t => t.status === 'DONE')) return 'ready';
  return input.dealStage === 'sales_accepted' ? 'opportunity' : 'finalization';
}
