// The dashboard is where a project moves on. When a PM drags a project out of Clients Opportunity
// into the first Trust step (Finalization / Technical), it is handed to Trust Lines: the project is
// opened in the Trust System with its deal's details — the same request Close Won sends
// (lib/trust/createProject) — so the Trust Lines dashboard has it too. Nothing is opened when the
// Trust System already has the number. Never throws.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { createTrustProject } from '@/lib/trust/createProject';
import { scopeToCategories } from '@/lib/sales/scope';
import { projectNumber } from '@/lib/keyClients/match';
import type { ScopeType } from '@/types/database';
import { sendProjectToTrust } from '@/lib/projects/quickOpen';

export { HANDOVER_STAGES } from '@/lib/board/handoverRule';

export type HandoverResult = { opened: boolean; existed?: boolean; error?: string; skipped?: string };

/** The deal behind a project number: an Opportunity first (won, else the newest), else a Potential. */
async function dealFor(admin: any, projectNo: string) {
  const cols = 'id, brand, title, region, external_project_code, scope_types, prospect_id, stage, created_at';
  const { data: opps } = await admin.from('opportunities').select(cols).ilike('external_project_code', `%${projectNo}%`).is('deleted_at', null).limit(20);
  const list = ((opps ?? []) as any[]).filter(o => projectNumber(o.external_project_code) === projectNo);
  list.sort((a, b) => (a.stage === 'closed_won' ? -1 : 0) - (b.stage === 'closed_won' ? -1 : 0) || String(b.created_at).localeCompare(String(a.created_at)));
  if (list[0]) return list[0];
  const { data: pots } = await admin.from('prospect_potentials').select('id, brand, title, region, external_project_code, prospect_id, created_at')
    .ilike('external_project_code', `%${projectNo}%`).is('deleted_at', null).limit(20);
  return ((pots ?? []) as any[]).find(p => projectNumber(p.external_project_code) === projectNo) ?? null;
}

/** Our own project with this number (Projects → New project), when there is exactly one. */
async function ownProjectFor(admin: any, projectNo: string): Promise<string | null> {
  const { data } = await admin.from('projects').select('id, code').ilike('code', `%${projectNo}%`).is('deleted_at', null).limit(20);
  const list = ((data ?? []) as { id: string; code: string }[]).filter(p => projectNumber(p.code) === projectNo);
  return list.length === 1 ? list[0].id : null;
}

/**
 * actorId / mayOpenOwn: who moved the card, and whether they may send our own projects to the
 * Trust System (Roles page → "Send projects to the Trust System") — used when the number has no
 * Sales deal but is a project opened here.
 */
export async function handOverToTrust(admin: any, projectNo: string, actorId: string | null = null, mayOpenOwn = false): Promise<HandoverResult> {
  try {
    // The Trust System numbers its projects with digits; a T-series job ("T1") isn't opened there.
    if (!/^\d+$/.test(projectNo)) return { opened: false, skipped: 'T-series number — the Trust System takes digits only' };
    const deal = await dealFor(admin, projectNo);
    if (!deal) {
      // No deal: a project opened here (short New project form) goes over with its own details.
      const own = await ownProjectFor(admin, projectNo);
      if (!own) return { opened: false, skipped: 'no Sales deal or project with this number' };
      if (!mayOpenOwn || !actorId) return { opened: false, skipped: 'you can’t send projects to the Trust System (Roles page)' };
      const r = await sendProjectToTrust(admin, own, actorId);
      if (!r.ok) return { opened: false, error: r.missing?.length ? `${r.error}: ${r.missing.join(', ')}` : r.error };
      return { opened: !r.existed, existed: r.existed };
    }
    if (!deal.region) return { opened: false, skipped: 'its deal has no region' };
    let customer: string | null = null;
    if (deal.prospect_id) {
      const { data: p } = await admin.from('prospects').select('organization_name, display_name').eq('id', deal.prospect_id).maybeSingle();
      customer = p?.organization_name || p?.display_name || null;
    }
    const types = scopeToCategories(Object.fromEntries(((deal.scope_types ?? []) as ScopeType[]).map(t => [t, true])));
    const r = await createTrustProject({
      region: deal.region, projectNo: Number(projectNo), name: deal.brand || customer || deal.title || `#${projectNo}`,
      address: deal.title ?? '', types,
    });
    return r.ok ? { opened: !r.existed, existed: r.existed } : { opened: false, error: r.error };
  } catch (e) {
    return { opened: false, error: e instanceof Error ? e.message : String(e) };
  }
}
