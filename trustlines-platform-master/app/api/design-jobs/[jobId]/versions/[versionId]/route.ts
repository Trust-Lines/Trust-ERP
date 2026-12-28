import { NextRequest, NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { emitEvent } from '@/lib/events';
import { notifyLeadWatchers } from '@/lib/sales/notify';
import { requireUserWithRole, loadDesignJobWithAccess, VERSION_TO_JOB_STATUS, DESIGN_MANAGE_ROLES, DESIGN_REVIEW_ROLES } from '@/lib/sales/design';

type Params = { params: Promise<{ jobId: string; versionId: string }> };
const VER_COLS = 'id, job_id, version_no, status, preview_link, notes, presented_at, customer_feedback, created_at';
const STATUSES = ['draft', 'submitted', 'presented', 'approved', 'revision_requested', 'rejected'];

export async function PATCH(req: NextRequest, { params }: Params) {
  const { jobId, versionId } = await params;
  const { user, role, admin, deny } = await requireUserWithRole();
  if (deny) return deny;
  const { job, deny: accessDeny } = await loadDesignJobWithAccess(admin, jobId, user.id, role);
  if (accessDeny) return accessDeny;

  const body = await req.json().catch(() => null) as {
    status?: string; preview_link?: string | null; notes?: string; customer_feedback?: string;
  } | null;
  if (!body) return NextResponse.json({ error: 'Invalid body' }, { status: 400 });

  const patch: Record<string, unknown> = {};
  if ('preview_link' in body) patch.preview_link = (body.preview_link ?? '') ? String(body.preview_link).trim() : null;
  if ('notes' in body) patch.notes = (body.notes ?? '').trim() || null;
  if ('customer_feedback' in body) patch.customer_feedback = (body.customer_feedback ?? '').trim() || null;
  if ('status' in body) {
    if (!STATUSES.includes(String(body.status))) return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    // Who may move a version where: the designer sends it (draft → submitted); Sales approves it or
    // asks for a revision; Ops / GM can set anything.
    const reviewer = DESIGN_REVIEW_ROLES.includes(role);
    if (reviewer || !DESIGN_MANAGE_ROLES.includes(role)) {
      const { data: cur } = await admin.from('sales_design_versions').select('status').eq('id', versionId).eq('job_id', jobId).maybeSingle();
      const from = (cur as { status?: string } | null)?.status;
      const to = String(body.status);
      const ok = reviewer
        ? from === 'submitted' && (to === 'approved' || to === 'revision_requested')
        : (to === 'draft' || to === 'submitted') && from !== 'approved' && from !== 'presented';
      if (!ok) return NextResponse.json({ error: reviewer ? 'Sales can only approve a design or ask for a revision' : 'Only Sales can approve a design' }, { status: 403 });
    }
    patch.status = body.status;
    if (body.status === 'presented') patch.presented_at = new Date().toISOString();
  }
  if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });

  const { data, error } = await admin.from('sales_design_versions').update(patch)
    .eq('id', versionId).eq('job_id', jobId).select(VER_COLS).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Version not found' }, { status: 404 });

  if (typeof patch.status === 'string' && VERSION_TO_JOB_STATUS[patch.status]) {
    await admin.from('sales_design_jobs').update({ status: VERSION_TO_JOB_STATUS[patch.status] }).eq('id', jobId);
  }

  // Design → Sales: whoever follows the deal (lead OR opportunity) plus whoever requested the job.
  if (patch.status === 'submitted' && job && (job.lead_intake_id || job.opportunity_id)) {
    const { data: jobRow } = await admin.from('sales_design_jobs').select('created_by').eq('id', jobId).maybeSingle();
    await notifyLeadWatchers(admin, {
      leadId: job.lead_intake_id ?? undefined, opportunityId: job.lead_intake_id ? undefined : job.opportunity_id ?? undefined,
      actorId: user.id, link: `/design/jobs?job=${jobId}`, extraUserIds: [(jobRow as { created_by?: string | null } | null)?.created_by],
      title: 'Design ready for review', body: `V${data.version_no} is ready for Sales review.`,
    });
  }

  if (patch.status === 'submitted' || patch.status === 'revision_requested') {
    await emitEvent(admin, {
      type: patch.status === 'submitted' ? 'design.version_submitted' : 'design.revision_requested',
      entityTable: 'sales_design_versions',
      entityId: versionId,
      projectId: null,
      leadId: job?.lead_intake_id ?? null,
      actorId: user.id,
      dedupeKey: `design.${patch.status}:${versionId}:v${data.version_no}`,
      payload: { versionNo: data.version_no, jobId },
    });
  }

  await logAudit({ actorId: user.id, action: 'design_version.updated', resource: `sales_design_version:${versionId}`, newValue: patch });
  return NextResponse.json({ version: data });
}
