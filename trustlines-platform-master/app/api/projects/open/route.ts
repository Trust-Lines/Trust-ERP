import { NextRequest, NextResponse } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { logAudit } from '@/lib/audit/log';
import {
  openQuickProject, parseQuickProject, sendProjectToTrust, trustNumberOf, PROJECT_OPEN_KEY, PROJECT_TO_TRUST_KEY, QuickOpenError,
} from '@/lib/projects/quickOpen';
import { isStartStage } from '@/lib/projects/quickOpenShared';
import { loadRequiredFields } from '@/lib/settings/projectRequired';

// Projects → New project (short form) and Dashboard → New project: opens a won job — number, row,
// Dropbox folders. From the dashboard the person also picks where it starts (startStage):
//   opportunity  — T-Lines only, Clients Opportunity on the board (the default)
//   finalization — T-Lines only, put in Finalization on the board (board_stage_overrides)
//   trust        — also opened in the Trust System (needs the "Send projects to Trust" switch)
// Without startStage nothing is sent to Trust here (see /api/projects/[id]/send-to-trust).
export async function POST(req: NextRequest) {
  const { user, role, admin, deny } = await requireApiPage(PROJECT_OPEN_KEY);
  if (deny) return deny;
  const raw = await req.json().catch(() => null) as Record<string, unknown> | null;
  const startStage = raw?.startStage == null || raw.startStage === '' ? null : raw.startStage;
  if (startStage !== null && !isStartStage(startStage)) return NextResponse.json({ error: 'Pick where the project starts' }, { status: 400 });
  if (startStage === 'trust' && !pageAllowed(role, await getRolePermissions(admin, role), PROJECT_TO_TRUST_KEY)) {
    return NextResponse.json({ error: 'You can’t send projects to Trust — pick a T-Lines stage.' }, { status: 403 });
  }
  // What is required: Settings → Project form (nothing by default).
  const parsed = parseQuickProject(raw, await loadRequiredFields(admin));
  if (!parsed.ok) return NextResponse.json({ error: 'Fill these in', missing: parsed.errors }, { status: 400 });
  let project: Awaited<ReturnType<typeof openQuickProject>>;
  try {
    project = await openQuickProject(admin, parsed.input, user.id, role);
  } catch (e) {
    if (e instanceof QuickOpenError) return NextResponse.json({ error: e.message, missing: e.errors }, { status: e.status });
    console.error('[projects/open]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not open the project' }, { status: 500 });
  }

  // The project is open from here on; a failed start step is reported, not undone.
  let trust: { ok: boolean; error?: string; missing?: string[] } | null = null;
  let stageError: string | null = null;
  if (startStage === 'trust') {
    const r = await sendProjectToTrust(admin, project.id, user.id);
    trust = r.ok ? { ok: true } : { ok: false, error: r.error, missing: r.missing };
  } else if (startStage === 'finalization') {
    const projectNo = String(trustNumberOf(project.code) ?? '');
    const { error } = projectNo
      ? await admin.from('board_stage_overrides').upsert(
        { project_no: projectNo, stage: 'finalization', note: null, set_by: user.id, set_at: new Date().toISOString() }, { onConflict: 'project_no' })
      : { error: { message: 'no project number' } };
    if (error) stageError = 'The project is open, but it could not be put in Finalization — move its card on the board.';
    else await logAudit({ actorId: user.id, action: 'board.stage_set', resource: `project_no:${projectNo}`, newValue: { stage: 'finalization', via: 'new_project' } });
  }
  return NextResponse.json({ project, trust, stageError });
}
