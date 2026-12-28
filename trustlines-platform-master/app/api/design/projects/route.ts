import { NextRequest, NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { normalizeProjectNo, regionFromProjectNo } from '@/lib/design/designProjects';
import {
  DESIGN_PROJECTS_NOT_READY, DESIGN_PROJECT_COLS, designPatch, isDuplicate, isUuid, requireDesignEditor, tableMissing,
} from '@/lib/design/projectsApi';

// Design → Projects: start a design record.
// { project_id, ...fields } → the design of a project in the system (its number comes from the project)
// { project_no, ...fields } → a pre-sale design; linked to the project with that number when one exists
export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireDesignEditor();
  if (deny) return deny;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const { patch, error } = designPatch(body);
  if (error) return NextResponse.json({ error }, { status: 400 });

  let projectId: string | null = null;
  let projectNo = typeof body.project_no === 'string' ? body.project_no.trim().slice(0, 60) : '';
  let projectRegion: string | null = null;

  if (body.project_id != null) {
    if (!isUuid(body.project_id)) return NextResponse.json({ error: 'Bad project' }, { status: 400 });
    const { data: p } = await admin.from('projects').select('id, code, region').eq('id', body.project_id).is('deleted_at', null).maybeSingle();
    if (!p) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    projectId = p.id; projectNo = p.code; projectRegion = p.region;
  } else {
    if (!normalizeProjectNo(projectNo)) return NextResponse.json({ error: 'Project number is required' }, { status: 400 });
    // Same number as a project in the system ("STNW529" = "STNW 529") → the design belongs to it.
    const { data: same } = await admin.from('projects').select('id, code, region')
      .is('deleted_at', null).limit(5000);
    const hit = ((same ?? []) as { id: string; code: string; region: string | null }[])
      .find(p => normalizeProjectNo(p.code) === normalizeProjectNo(projectNo));
    if (hit) { projectId = hit.id; projectNo = hit.code; projectRegion = hit.region; }
  }

  const row = {
    stage: 'new_incoming',
    ...patch,
    project_no: projectNo,
    project_id: projectId,
    region: (patch.region as string | null | undefined) ?? projectRegion ?? regionFromProjectNo(projectNo),
    created_by: user.id,
  };
  const { data, error: insErr } = await admin.from('design_projects').insert(row).select(DESIGN_PROJECT_COLS).single();
  if (insErr) {
    if (tableMissing(insErr)) return NextResponse.json({ error: DESIGN_PROJECTS_NOT_READY }, { status: 409 });
    if (isDuplicate(insErr)) return NextResponse.json({ error: `${projectNo} already has a design` }, { status: 409 });
    return NextResponse.json({ error: insErr.message }, { status: 500 });
  }
  await logAudit({ actorId: user.id, action: 'design_project.created', projectId, resource: `design_project:${data.id}`, newValue: row });
  return NextResponse.json({ design: data }, { status: 201 });
}
