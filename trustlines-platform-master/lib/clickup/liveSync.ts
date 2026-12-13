// ClickUp → app, live (webhook, app/api/clickup/webhook). Migration 167.
//
//  - A NEW ClickUp contact / deal: one run of the nightly top-up (lib/clickup/dailySync — same rules:
//    held-back contacts, no invented companies, no duplicates), started at once. One run at a time
//    (clickup_sync_state lock); events during a run mark it dirty and it runs once more.
//  - A CHANGED deal already in the app: each synced field takes ClickUp's new value unless someone
//    changed that field in the app since it was last synced (its value no longer equals the ClickUp
//    snapshot) — then it is left alone and the difference goes to clickup_conflicts for a person.
//    ClickUp's Status OP label follows; the deal's own stage (which drives Close Won → project) is
//    never changed silently: a different Status OP stage is a conflict to accept with one click.
//  - Its comments and files are brought in (idempotent).

/* eslint-disable @typescript-eslint/no-explicit-any */

import { getTaskFull, type ClickUpTask } from './client';
import { mapStatusOp, mapTaskToOpportunityCandidate } from './importOpportunitiesMapping';
import { importNeedDetails, runClickUpSync } from './dailySync';
import type { RegionTag } from './importMapping';

export { dealFields } from './dealFields';
export type { DealKind, FieldValue, Conflict } from './dealFields';
import { dealFields, type DealKind, type FieldValue, type Conflict } from './dealFields';

/** Same value for our purposes: dates compared by instant, numbers by value, JSON by content. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return (a ?? null) === (b ?? null) || (isBlank(a) && isBlank(b));
  if (typeof a === 'string' && typeof b === 'string') {
    const ta = Date.parse(a), tb = Date.parse(b);
    if (/^\d{4}-\d{2}-\d{2}/.test(a) && /^\d{4}-\d{2}-\d{2}/.test(b) && !Number.isNaN(ta) && !Number.isNaN(tb)) return ta === tb;
    return a.trim() === b.trim();
  }
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  return JSON.stringify(a) === JSON.stringify(b);
}
const isBlank = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

/**
 * What to do with a deal when its ClickUp task changed. Pure.
 * `row` = the deal now, `snapshot` = ClickUp's values as last synced, `incoming` = ClickUp's values now.
 */
export function planDealUpdate(
  row: Record<string, unknown>, snapshot: Record<string, unknown> | null, incoming: Record<string, FieldValue>,
  conflicts: Record<string, Conflict> | null, now: string,
): { patch: Record<string, unknown>; snapshot: Record<string, unknown>; conflicts: Record<string, Conflict> } {
  const patch: Record<string, unknown> = {};
  const snap: Record<string, unknown> = { ...(snapshot ?? {}) };
  const open: Record<string, Conflict> = { ...(conflicts ?? {}) };
  for (const [col, value] of Object.entries(incoming)) {
    const current = row[col];
    const before = snap[col];
    snap[col] = value;
    if (sameValue(current, value)) { delete open[col]; continue; }
    const editedHere = col in (snapshot ?? {}) && !sameValue(current, before);
    if (!editedHere) { patch[col] = value; delete open[col]; continue; }
    // Changed in both places: keep ours, tell people — unless ClickUp hasn't moved since last time.
    if (!(col in (snapshot ?? {})) || !sameValue(before, value)) open[col] = { clickup: value, at: now };
  }
  return { patch, snapshot: snap, conflicts: open };
}

/** Status OP → what the deal should be. A stage / kind change is never applied silently. */
export function stageNotice(kind: DealKind, row: { stage?: string | null }, statusOp: string, now: string): Record<string, Conflict> {
  const outcome = mapStatusOp(statusOp);
  if (kind === 'potential') {
    return outcome.kind === 'opportunity'
      ? { kind: { clickup: statusOp, at: now, note: 'ClickUp made this an Opportunity — use Convert to Opportunity' } }
      : {};
  }
  if (outcome.kind === 'potential') return {};
  if (row.stage === outcome.stage) return {};
  return { stage: { clickup: outcome.stage, at: now, note: `ClickUp Status OP: ${statusOp}` } };
}

// ── The webhook's work ────────────────────────────────────────────────────────────────

const TABLE: Record<DealKind, string> = { opportunity: 'opportunities', potential: 'prospect_potentials' };

/** A ClickUp task changed: update the deal it is (if any) and bring in its comments / files. */
export async function syncChangedTask(admin: any, taskId: string): Promise<'updated' | 'unchanged' | 'not_ours'> {
  const found = await findDeal(admin, taskId);
  if (!found) return 'not_ours';
  const { kind, row } = found;
  let task: ClickUpTask;
  try { task = await getTaskFull(taskId); } catch { return 'unchanged'; }
  const c = mapTaskToOpportunityCandidate(task, (row.region ?? 'TLINES_NE') as RegionTag);
  const now = new Date().toISOString();
  const plan = planDealUpdate(row, row.clickup_snapshot ?? null, dealFields(c, kind), row.clickup_conflicts ?? null, now);
  // Stage / kind notices replace the previous ones (they follow ClickUp's current Status OP).
  delete plan.conflicts.stage; delete plan.conflicts.kind;
  Object.assign(plan.conflicts, stageNotice(kind, row, c.statusOpRaw, now));
  const changed = Object.keys(plan.patch).length > 0
    || JSON.stringify(plan.conflicts) !== JSON.stringify(row.clickup_conflicts ?? {})
    || JSON.stringify(plan.snapshot) !== JSON.stringify(row.clickup_snapshot ?? {});
  if (changed) {
    const { error } = await admin.from(TABLE[kind]).update({
      ...plan.patch, clickup_snapshot: plan.snapshot,
      clickup_conflicts: Object.keys(plan.conflicts).length ? plan.conflicts : null, updated_at: now,
    }).eq('id', row.id);
    if (error) throw new Error(`${TABLE[kind]}: ${error.message}`);
  }
  if (row.need_id) {
    await importNeedDetails(admin, { id: row.need_id, title: row.title ?? c.siteName, region: row.region ?? null }, taskId, []);
  }
  return changed ? 'updated' : 'unchanged';
}

async function findDeal(admin: any, taskId: string): Promise<{ kind: DealKind; row: any } | null> {
  for (const kind of ['opportunity', 'potential'] as DealKind[]) {
    const { data } = await admin.from(TABLE[kind]).select('*').eq('external_source', 'clickup').eq('external_ref', taskId).is('deleted_at', null).maybeSingle();
    if (data) return { kind, row: data };
  }
  return null;
}

/**
 * Something new in ClickUp: run the top-up now — one run at a time. If a run is going, mark it
 * dirty so it runs once more when it ends (the lock is taken back after 10 minutes if a run died).
 */
export async function runTopUpSoon(admin: any, actorId: string): Promise<'ran' | 'queued'> {
  const now = new Date().toISOString();
  await admin.from('clickup_sync_state').update({ dirty: true, last_event_at: now }).eq('id', 1);
  const stale = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data: got } = await admin.from('clickup_sync_state').update({ running_since: now })
    .eq('id', 1).or(`running_since.is.null,running_since.lt.${stale}`).select('id');
  if (!got?.length) return 'queued';
  try {
    for (let pass = 0; pass < 3; pass++) {
      await admin.from('clickup_sync_state').update({ dirty: false }).eq('id', 1);
      await runClickUpSync(admin, { write: true, actorId });
      const { data: s } = await admin.from('clickup_sync_state').select('dirty').eq('id', 1).maybeSingle();
      if (!s?.dirty) break;
    }
  } finally {
    await admin.from('clickup_sync_state').update({ running_since: null, last_run_at: new Date().toISOString() }).eq('id', 1);
  }
  return 'ran';
}

/** Applies one open conflict the ClickUp way ("take") or drops it ("keep" ours). */
export function resolveConflict(
  kind: DealKind, conflicts: Record<string, Conflict> | null, column: string, action: 'take' | 'keep',
): { patch: Record<string, unknown>; conflicts: Record<string, Conflict> | null; error?: string } {
  const open = { ...(conflicts ?? {}) };
  const c = open[column];
  if (!c) return { patch: {}, conflicts, error: 'Nothing to resolve' };
  delete open[column];
  const rest = Object.keys(open).length ? open : null;
  if (action === 'keep') return { patch: {}, conflicts: rest };
  if (column === 'kind') return { patch: {}, conflicts, error: 'Use Convert to Opportunity on the deal' };
  if (column === 'stage') {
    if (kind !== 'opportunity') return { patch: {}, conflicts, error: 'Not an Opportunity' };
    if (c.clickup === 'closed_won') return { patch: {}, conflicts, error: 'Close it as won from Handoffs — that opens the project' };
    return { patch: { stage: c.clickup }, conflicts: rest };
  }
  return { patch: { [column]: c.clickup }, conflicts: rest };
}
