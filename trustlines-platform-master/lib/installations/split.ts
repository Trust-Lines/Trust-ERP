// Installation plan ↔ dashboard cards (migration 179).
//
// A project moves to the board's Installation step only when someone says the installation has
// started: its row in the plan is In Progress / Delayed / On Hold (a planned date that has passed
// is not enough — the plan came from a spreadsheet and its dates are plans). Completed → the
// Completed step. A row can cover only some of the project's Trust types (`types`): those types
// leave the project's own card, the rest keep their step. No types = the whole project.
// Rows in the page's trash (deleted_at) count for nothing.

import { projectNumber } from '@/lib/keyClients/match';

/** Statuses that mean "installing" on the board. */
export const STARTED_STATUSES = ['In Progress', 'Delayed', 'On Hold'];

export interface InstallRowLike {
  project_no: string | null;
  status: string | null;
  types?: string[] | null;
  deleted_at?: string | null;
}

export const isLive = (r: { deleted_at?: string | null }) => !r.deleted_at;

/** The board step an installation row puts its types in, or null (not started yet). */
export function installStage(r: InstallRowLike): 'installation' | 'completed' | null {
  if (!isLive(r)) return null;
  if (r.status === 'Completed') return 'completed';
  return STARTED_STATUSES.includes(r.status ?? '') ? 'installation' : null;
}

/** "#480 STG 1" → "480". */
export const installNumber = (projectNo: string | null) =>
  projectNumber(String(projectNo ?? '').replace(/^#+\s*/, ''));

/** A Trust type as one key: "MILLWORK", "Millwork", "millwork" → "MILLWORK". */
export const typeKey = (t: string | null | undefined) => String(t ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');

export interface OnSite { all: boolean; types: Set<string> }

/** Per project number: which of its types are at installation (started or completed). */
export function typesOnSite(rows: InstallRowLike[]): Map<string, OnSite> {
  const out = new Map<string, OnSite>();
  for (const r of rows) {
    if (!installStage(r)) continue;
    const no = installNumber(r.project_no);
    if (!no) continue;
    const cur = out.get(no) ?? { all: false, types: new Set<string>() };
    if (!r.types || r.types.length === 0) cur.all = true;
    else for (const t of r.types) cur.types.add(typeKey(t));
    out.set(no, cur);
  }
  return out;
}

/** The items a project's own card keeps: those whose type isn't at installation. */
export function itemsLeft<T extends { type: string | null }>(items: T[] | null | undefined, onSite: OnSite | undefined): T[] {
  const list = items ?? [];
  if (!onSite) return list;
  if (onSite.all) return [];
  return list.filter(i => !onSite.types.has(typeKey(i.type)));
}

/** The items an installation card shows: its own types (all of them when it has none). */
export function itemsOf<T extends { type: string | null }>(items: T[] | null | undefined, types: string[] | null | undefined): T[] {
  const list = items ?? [];
  if (!types || types.length === 0) return list;
  const want = new Set(types.map(typeKey));
  return list.filter(i => want.has(typeKey(i.type)));
}
