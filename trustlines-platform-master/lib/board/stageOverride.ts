// A project's dashboard stage set by hand (board_stage_overrides, migration 166). The board works
// each card's stage out by itself; an override moves every card of that project number to the one
// stage the PM picked, and the project then shows once (one card), where the PM put it.

/* eslint-disable @typescript-eslint/no-explicit-any */

export const BOARD_STAGES = ['opportunity', 'active_opportunity', 'finalization', 'technical', 'to_production', 'in_production', 'shipped', 'ready', 'installation', 'completed'] as const;
export type BoardStage = (typeof BOARD_STAGES)[number];

export const BOARD_STAGE_LABEL: Record<BoardStage, string> = {
  opportunity: 'Clients Opportunity', active_opportunity: 'Active Opportunity', finalization: 'Finalization', technical: 'Technical / PO + PF',
  to_production: 'To Production', in_production: 'Production In Progress', shipped: 'Shipped',
  ready: 'Ready For Installation', installation: 'Installation', completed: 'Completed',
};

export const isBoardStage = (v: unknown): v is BoardStage => typeof v === 'string' && (BOARD_STAGES as readonly string[]).includes(v);

export interface StageOverride { projectNo: string; stage: BoardStage; note: string | null; setBy: string | null; setByName: string | null; setAt: string }

/** Every override by project number. Empty before migration 166. */
export async function loadStageOverrides(admin: any): Promise<Map<string, StageOverride>> {
  const out = new Map<string, StageOverride>();
  try {
    const { data, error } = await admin.from('board_stage_overrides').select('project_no, stage, note, set_by, set_at').limit(5000);
    if (error) return out;
    const rows = (data ?? []) as { project_no: string; stage: string; note: string | null; set_by: string | null; set_at: string }[];
    const ids = [...new Set(rows.map(r => r.set_by).filter((v): v is string => !!v))];
    const { data: people } = ids.length ? await admin.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
    const nameOf = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map(p => [p.id, p.full_name]));
    for (const r of rows) {
      if (!isBoardStage(r.stage)) continue;
      out.set(r.project_no, { projectNo: r.project_no, stage: r.stage, note: r.note, setBy: r.set_by, setByName: r.set_by ? nameOf.get(r.set_by) ?? null : null, setAt: r.set_at });
    }
  } catch { /* no overrides */ }
  return out;
}

interface Card { kind: string; projectNo?: string | null }
interface Section<C> { key: string; items: C[] }
interface Column<C> { sections: Section<C>[] }

/** Which of a project's cards stays when it is moved: a Trust card, then our project, then a deal, then an install. */
const KEEP_ORDER = ['trust', 'project', 'opportunity'];

/**
 * Moves each overridden project to its stage: of all its cards (any column, any section) one is
 * kept — in the column it was in — and put in the picked section, tagged with `override` and
 * `autoStage` (where the board would have put it); the others are dropped. Pure; the input is
 * not changed. A project with no card on the board is left alone.
 */
export function applyStageOverrides<C extends Card, S extends Section<C>, Col extends Column<C> & { sections: S[] }>(
  columns: Col[], overrides: Map<string, StageOverride>,
  /** Cards for placed projects with no card on the board (a won deal the Trust System doesn't know), by number. */
  extra: Map<string, { col: number; item: C }> = new Map(),
): Col[] {
  if (!overrides.size) return columns;
  // Find each overridden project's cards.
  const found = new Map<string, { col: number; section: string; item: C }[]>();
  columns.forEach((c, ci) => c.sections.forEach(s => s.items.forEach(item => {
    const no = item.projectNo ?? null;
    if (no && overrides.has(no)) (found.get(no) ?? found.set(no, []).get(no)!).push({ col: ci, section: s.key, item });
  })));
  const keep = new Map<string, { col: number; section: string; item: C }>();
  for (const [no, cards] of found) {
    const pick = [...cards].sort((a, b) => rank(a.item.kind) - rank(b.item.kind))[0];
    keep.set(no, pick);
  }
  for (const [no, e] of extra) if (overrides.has(no) && !keep.has(no) && columns[e.col]) keep.set(no, { col: e.col, section: 'none', item: e.item });
  return columns.map((c, ci) => ({
    ...c,
    sections: c.sections.map(s => {
      const rest = s.items.filter(i => !(i.projectNo && keep.has(i.projectNo)));
      const moved = [...keep.entries()]
        .filter(([no, k]) => k.col === ci && overrides.get(no)!.stage === s.key)
        .map(([no, k]) => ({ ...k.item, override: overrides.get(no)!, autoStage: k.section }));
      return { ...s, items: [...moved, ...rest] };
    }),
  }));
}

function rank(kind: string) {
  const i = KEEP_ORDER.indexOf(kind);
  return i < 0 ? KEEP_ORDER.length : i;
}
