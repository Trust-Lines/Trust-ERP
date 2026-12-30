// Won deals with no project (migration 172): every ClickUp deal closed as won whose project number
// no system has a project for — not the Trust System, not our projects, not the installation plan,
// and not already put on the board by a PM. ClickUp only says "DEAL CLOSED", so someone decides on
// the "Won deals — no project" page what each one is. Reads only.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { loadTrustProjects } from '@/lib/trust/board';
import { projectNumber } from '@/lib/keyClients/match';
import { isBoardStage, type BoardStage } from '@/lib/board/stageOverride';
import { loadPlacements } from '@/lib/board/placements';

export interface WonDeal {
  id: string; title: string; brand: string | null; client: string | null; region: string | null;
  code: string | null; closedAt: string | null;
}
export interface WonGroup { projectNo: string; deals: WonDeal[]; closedAt: string | null }
export interface WonDecision {
  decision: 'placed' | 'not_project'; stage: BoardStage | null; note: string | null;
  decidedByName: string | null; decidedAt: string;
}
export interface WonDealsData {
  pending: WonGroup[];
  decided: (WonGroup & { decided: WonDecision })[];
  /** Won deals whose code isn't a project number at all — they need one in ClickUp first. */
  noNumber: WonDeal[];
  /** Migration 172 not run yet. */
  missingTable: boolean;
}

/** Group won deals by project number; the newest close date first. Pure. */
export function groupWonDeals(deals: WonDeal[]): { groups: WonGroup[]; noNumber: WonDeal[] } {
  const byNo = new Map<string, WonDeal[]>();
  const noNumber: WonDeal[] = [];
  for (const d of deals) {
    const no = projectNumber(d.code);
    if (!no) { noNumber.push(d); continue; }
    (byNo.get(no) ?? byNo.set(no, []).get(no)!).push(d);
  }
  const groups = [...byNo].map(([projectNo, list]) => {
    const sorted = [...list].sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? ''));
    return { projectNo, deals: sorted, closedAt: sorted[0]?.closedAt ?? null };
  });
  groups.sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? '') || a.projectNo.localeCompare(b.projectNo));
  return { groups, noNumber };
}

async function allRows(admin: any, table: string, cols: string, filter: (q: any) => any): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await filter(admin.from(table).select(cols)).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/** Throws when the Trust System can't be read: without it every Trust project would look missing. */
export async function loadWonDeals(admin: any): Promise<WonDealsData> {
  const [won, projects, installs, overrides, trust, dec] = await Promise.all([
    allRows(admin, 'opportunities', 'id, title, brand, region, external_project_code, closed_at, prospect_id, prospects(organization_name, display_name)',
      q => q.eq('stage', 'closed_won').is('deleted_at', null)),
    allRows(admin, 'projects', 'code', q => q.is('deleted_at', null)),
    allRows(admin, 'installations', 'project_no', q => q),
    admin.from('board_stage_overrides').select('project_no').limit(5000),
    loadTrustProjects({ includeDone: true }),
    admin.from('won_deal_decisions').select('project_no, decision, stage, note, decided_by, decided_at').limit(5000),
  ]);
  // A deal already put on the board as its own card, or kept off it (board_deal_placements, 197), is decided.
  const placedDeals = new Set((await loadPlacements(admin)).list.filter(p => p.dealKind === 'opportunity').map(p => p.dealId));
  if (trust.error) throw new Error(`The Trust System couldn't be read (${trust.error}) — try again in a moment.`);

  const known = new Set<string>([
    ...projects.map((p: any) => projectNumber(p.code)),
    ...installs.map((i: any) => projectNumber(i.project_no)),
    ...trust.projects.map(p => projectNumber(String(p.projectNo))),
  ].filter((n): n is string => !!n));
  const placedByPm = new Set<string>(((overrides.data ?? []) as { project_no: string }[]).map(o => o.project_no));

  const missingTable = !!dec.error;
  const rows = (dec.error ? [] : dec.data ?? []) as { project_no: string; decision: 'placed' | 'not_project'; stage: string | null; note: string | null; decided_by: string | null; decided_at: string }[];
  const ids = [...new Set(rows.map(r => r.decided_by).filter((v): v is string => !!v))];
  const { data: people } = ids.length ? await admin.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const nameOf = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map(p => [p.id, p.full_name]));
  const decisions = new Map(rows.map(r => [r.project_no, {
    decision: r.decision, stage: isBoardStage(r.stage) ? r.stage : null, note: r.note,
    decidedByName: r.decided_by ? nameOf.get(r.decided_by) ?? null : null, decidedAt: r.decided_at,
  } satisfies WonDecision]));

  const deals: WonDeal[] = won.filter((o: any) => !placedDeals.has(o.id)).map((o: any) => ({
    id: o.id, title: String(o.title ?? '').replace(/\s+/g, ' ').trim() || 'Untitled deal', brand: o.brand ?? null,
    client: o.prospects?.organization_name || o.prospects?.display_name || null, region: o.region ?? null,
    code: o.external_project_code ?? null, closedAt: o.closed_at ?? null,
  }));
  const { groups, noNumber } = groupWonDeals(deals);

  const pending: WonGroup[] = [];
  const decided: WonDealsData['decided'] = [];
  for (const g of groups) {
    const d = decisions.get(g.projectNo);
    if (d) decided.push({ ...g, decided: d });
    else if (!known.has(g.projectNo) && !placedByPm.has(g.projectNo)) pending.push(g);
  }
  decided.sort((a, b) => b.decided.decidedAt.localeCompare(a.decided.decidedAt));
  return { pending, decided, noNumber, missingTable };
}
