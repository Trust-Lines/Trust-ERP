
import {
  deriveLifecycle,
  redactLifecycleForRole,
  canSeeInternalSupply,
  PHASE_LABELS,
  phaseRank,
  LIFECYCLE_PHASES,
  type LifecycleInput,
  type LifecycleResult,
  type LifecyclePhase,
  type LifecycleBlocker,
  type LifecycleItem,
} from './projectLifecycle';
import { nextActions, type NextAction } from './nextActions';
import { liveOverlay, loadLiveContext, trustKeyFor, type LiveContext } from '@/lib/workspace/live';
import { typeLabel, type TrustProject } from '@/lib/trust/board';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface RailStage {
  phase:    LifecyclePhase;
  label:    string;
  state:    'done' | 'active' | 'upcoming';
}

export interface PendingCounts {
  openApprovals:    number;
  openChangeRequests: number;
  overdueFollowUps: number;
}

export interface CockpitData {
  projectId:   string;
  projectCode: string;
  projectName: string;
  lifecycle:   LifecycleResult;
  rail:        RailStage[];
  nextActions: NextAction[];
  pending:     PendingCounts;
  canSeeInternal: boolean;
}

export interface CockpitInput {
  project:     LifecycleInput['project'] & { code: string; name: string; tlines_pm_id?: string | null; trustlines_pm_id?: string | null };
  lifecycle:   Omit<LifecycleInput, 'project'>;
  pending:     PendingCounts;
}

export function buildRail(active: LifecyclePhase): RailStage[] {
  const activeRank = phaseRank(active);
  return LIFECYCLE_PHASES.map(phase => ({
    phase,
    label: PHASE_LABELS[phase],
    state: phaseRank(phase) < activeRank ? 'done' : phaseRank(phase) === activeRank ? 'active' : 'upcoming',
  }));
}

export function assembleCockpit(input: CockpitInput, projectId: string, role: string | null | undefined): CockpitData {
  const raw = deriveLifecycle({ project: input.project, ...input.lifecycle });
  const lifecycle = redactLifecycleForRole(raw, role);
  const canSeeInternal = canSeeInternalSupply(role);

  return {
    projectId,
    projectCode: input.project.code,
    projectName: input.project.name,
    lifecycle,
    rail: buildRail(lifecycle.phase),
    nextActions: nextActions(lifecycle, projectId),
    pending: input.pending,
    canSeeInternal,
  };
}

// Trust System item → the lifecycle engine's item. The Trust System is where production is run, so
// for a project it knows, its items (not the never-updated production_items) drive the Types card.
const TRUST_STATUS: Record<string, string> = { TO_ORDER: 'NOT_ORDERED', BOOKS_IN_PROGRESS: 'ORDERED', HOLD_BOOKS: 'ORDERED' };
const trustSign = (v: string | null | undefined): string =>
  v === 'SIGNED' || v === 'SIGNED_WITH_EST_PRICE' ? 'SIGNED'
  : v === 'WAITING_T_TO_SIGN' || v === 'WAITING_TLINES_TO_SIGN' ? 'READY_TO_SIGN'
  : v ?? 'NOT_SIGNED';
export function trustItemsForLifecycle(trust: TrustProject): LifecycleItem[] {
  return (trust.items ?? []).map((it, i) => {
    const status = TRUST_STATUS[it.status ?? ''] ?? it.status ?? 'NOT_ORDERED';
    return {
      id: `trust:${trust.id}:${i}`,
      type: typeLabel(it.type) ?? 'Item',
      status,
      // The Trust System doesn't list the vendor; a PF code or anything past "not ordered" means one is chosen.
      hasVendor: !!it.pfCode || status !== 'NOT_ORDERED',
      poSignStatus: trustSign(it.poSignStatus),
      pfSignStatus: trustSign(it.pfSignStatus),
      targetDate: null,
    };
  });
}

const PROJECT_COLS =
  'id, code, name, is_draft, delivered_to_trust_at, current_stage, customer_id, tlines_pm_id, trustlines_pm_id';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function loadCockpit(admin: any, projectId: string, role: string | null | undefined): Promise<(CockpitData & { inTrust: boolean }) | null> {
  const { data: project } = await admin.from('projects').select(PROJECT_COLS).eq('id', projectId).maybeSingle();
  if (!project) return null;

  const today = todayIso();
  // Live sources (Trust System + installation plan). Never throws; a failed read just means no overlay.
  const liveP: Promise<LiveContext | null> = loadLiveContext(admin).catch(() => null);

  const { data: lead } = await admin.from('lead_intake').select('id').eq('project_id', projectId).maybeSingle();
  const leadId = (lead as { id: string } | null)?.id ?? null;

  const [
    designJobsRes, handoverRes, siteRes, crRes, itemsRes, apprRes, planRes, followUpRes,
  ] = await Promise.all([
    leadId
      ? admin.from('sales_design_jobs').select('status').eq('lead_intake_id', leadId).is('deleted_at', null).limit(50)
      : Promise.resolve({ data: [] }),
    admin.from('project_handovers').select('status').eq('project_id', projectId).maybeSingle(),
    admin.from('site_readiness').select('overall_status').eq('project_id', projectId).maybeSingle(),
    admin.from('change_requests').select('status').eq('project_id', projectId).is('deleted_at', null).limit(200),
    admin.from('production_items')
      .select('id, type, status, vendor_id, po_sign_status, pf_sign_status, target_date')
      .eq('project_id', projectId).eq('source', 'project').is('deleted_at', null).limit(200),
    admin.from('document_approvals').select('doc_type, status').eq('project_id', projectId).eq('status', 'pending').limit(200),
    admin.from('delivery_plans').select('status, customer_accepted').eq('project_id', projectId).maybeSingle(),
    project.customer_id
      ? admin.from('customer_follow_ups').select('status, due_date').eq('project_id', projectId).is('deleted_at', null).limit(200)
      : Promise.resolve({ data: [] }),
  ]);

  const rows = <T,>(r: { data: T[] | null; error?: unknown } | { data: T | null }): T[] =>
    Array.isArray((r as { data: unknown }).data) ? ((r as { data: T[] }).data ?? []) : [];

  const live = await liveP;
  const trustKey = live ? trustKeyFor(project.code, live.trustByNo) : null;
  const trust = trustKey && live ? live.trustByNo.get(trustKey) ?? null : null;

  const dbItems = rows<{ id: string; type: string; status: string; vendor_id: string | null; po_sign_status: string; pf_sign_status: string; target_date: string | null }>(itemsRes)
    .map(i => ({
      id: i.id, type: i.type, status: i.status,
      hasVendor: !!i.vendor_id,
      poSignStatus: i.po_sign_status, pfSignStatus: i.pf_sign_status,
      targetDate: i.target_date,
    }));
  const items = trust ? trustItemsForLifecycle(trust) : dbItems;

  const changeRequests = rows<{ status: string }>(crRes);
  const pendingApprovals = rows<{ doc_type: string | null }>(apprRes);
  const followUps = rows<{ status: string; due_date: string }>(followUpRes);

  const pending: PendingCounts = {
    openApprovals:      pendingApprovals.length,
    openChangeRequests: changeRequests.filter(c => c.status === 'open' || c.status === 'under_review').length,
    overdueFollowUps:   followUps.filter(f => f.status === 'open' && f.due_date < today).length,
  };

  const handover = (handoverRes as { data: { status: string } | null }).data ?? null;
  const site     = (siteRes as { data: { overall_status: string } | null }).data ?? null;
  const plan     = (planRes as { data: { status: string; customer_accepted?: boolean } | null }).data ?? null;

  const cockpit = assembleCockpit({
    project,
    lifecycle: {
      designJobs:      rows<{ status: string }>(designJobsRes),
      handover,
      siteReadiness:   site,
      changeRequests,
      items,
      pendingApprovals,
      deliveryPlan:    plan,
      now: today,
    },
    pending,
  }, projectId, role);

  // Projects run in the Trust System / installation plan: phase, warnings and next actions follow
  // those (same reading as the PM workspace), not this app's unused hand-off records.
  const over = live ? liveOverlay({ code: project.code, phase: cockpit.lifecycle.phase, phaseLabel: '', blockers: cockpit.lifecycle.blockers }, live, today) : null;
  if (!over) return { ...cockpit, inTrust: !!trust };
  const lifecycle = { ...cockpit.lifecycle, phase: over.phase, blockers: over.blockers as LifecycleBlocker[] };
  return { ...cockpit, lifecycle, rail: buildRail(over.phase), nextActions: nextActions(lifecycle, projectId), inTrust: !!trust };
}
