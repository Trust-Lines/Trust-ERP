// Installation plan ← dashboard projects (migration 179): the projects that can be taken into
// installation, and their Trust types. Server-side only (reads the Trust System, GET only).

import { loadTrustProjects, typeLabel, type TrustProject } from '@/lib/trust/board';
import { projectNumber } from '@/lib/keyClients/match';
import { REGIONS } from '@/lib/regions';
import { installNumber, installStage, isLive, siteFor, stageKey, typeKey, typesOnSite, type InstallRowLike } from './split';

export interface CandidateType { key: string; label: string; statuses: string[]; onSite: boolean }
export interface Candidate {
  /** The Trust System's number, stage included ("417", "417-STG2") — one per dashboard card. */
  projectNo: string;
  name: string;
  address: string | null;
  branch: string | null;
  types: CandidateType[];
  /** A row already in the plan for this number, not started yet: taking it in starts that row. */
  plannedRow: { id: string; start: string | null } | null;
}

/** Per type: its statuses as the Trust System writes them, and whether it is at installation. */
export function candidateTypes(p: Pick<TrustProject, 'items'>, onSiteTypes: Set<string>): CandidateType[] {
  const byType = new Map<string, Set<string>>();
  for (const i of p.items ?? []) {
    const k = typeKey(i.type);
    if (!k) continue;
    if (!byType.has(k)) byType.set(k, new Set());
    if (i.status) byType.get(k)!.add(typeLabel(i.status) ?? i.status);
  }
  return [...byType].map(([key, ss]) => ({ key, label: typeLabel(key) ?? key, statuses: [...ss], onSite: onSiteTypes.has(key) }));
}

type Row = InstallRowLike & { id: string; planned_start: string | null };

/**
 * The plan's not-started row for a project (earliest start), if any: one with exactly its number
 * ("#417-STG2"), else — only when no other Trust project shares the digits — one with its digits.
 */
export function plannedRowFor(rows: Row[], trustNo: string, sharedDigits = false): Row | null {
  const open = rows.filter(r => isLive(r) && !installStage(r));
  const byStart = (a: Row, b: Row) => String(a.planned_start ?? '9').localeCompare(String(b.planned_start ?? '9'));
  const exact = open.filter(r => stageKey(r.project_no) === stageKey(trustNo)).sort(byStart)[0];
  if (exact || sharedDigits) return exact ?? null;
  const no = installNumber(trustNo);
  return open.filter(r => !!no && installNumber(r.project_no) === no).sort(byStart)[0] ?? null;
}

/** Every dashboard (Trust System) project with at least one type not at installation yet. */
export async function loadCandidates(rows: Row[]): Promise<{ candidates: Candidate[]; error: string | null; projects: TrustProject[] }> {
  const trust = await loadTrustProjects();
  const onSite = typesOnSite(rows, trust.projects.map(p => p.projectNo));
  const branchOf = new Map(REGIONS.map(r => [r.code, r.dropboxShort]));
  const digitCount = new Map<string, number>();
  for (const p of trust.projects) { const n = projectNumber(p.projectNo); if (n) digitCount.set(n, (digitCount.get(n) ?? 0) + 1); }
  const candidates: Candidate[] = [];
  for (const p of trust.projects) {
    const no = projectNumber(p.projectNo);
    if (!no) continue;
    const site = siteFor(onSite, p.projectNo);
    if (site?.all) continue;
    const types = candidateTypes(p, site?.types ?? new Set());
    if (site && types.length > 0 && types.every(t => t.onSite)) continue;
    const planned = plannedRowFor(rows, p.projectNo, (digitCount.get(no) ?? 0) > 1);
    candidates.push({
      projectNo: String(p.projectNo).replace(/^#+\s*/, '').trim(), name: p.name, address: p.address, branch: branchOf.get(p.bucket) ?? null, types,
      plannedRow: planned ? { id: planned.id, start: planned.planned_start } : null,
    });
  }
  candidates.sort((a, b) => (Number(a.projectNo.replace(/\D.*$/, '')) || 0) - (Number(b.projectNo.replace(/\D.*$/, '')) || 0) || a.projectNo.localeCompare(b.projectNo));
  return { candidates, error: trust.error, projects: trust.projects };
}
