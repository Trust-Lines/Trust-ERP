import { NextRequest, NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { dropboxForPath } from '@/lib/dropbox/client';
import { dropboxErrorInfo, dropboxErrorMessage } from '@/lib/dropbox/errors';
import { DESIGN_PROJECTS_NOT_READY, isUuid, requireDesignFolders, tableMissing } from '@/lib/design/projectsApi';
import { insideDesignRoots } from '@/lib/design/loadDesignRows';

// Folder matching → Link / No folder / Unlink. Stored on the project's design record (made when it
// has none); nothing in Dropbox or on the Design server changes.
// { project_id, path }        this project's design folder is `path`
// { project_id, none: true }  this project has no folder on the Design server
// { project_id }              forget the choice (back to the match by number)
export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireDesignFolders();
  if (deny) return deny;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (!isUuid(body.project_id)) return NextResponse.json({ error: 'Bad project' }, { status: 400 });
  const none = body.none === true;
  const path = typeof body.path === 'string' && body.path.trim() ? body.path.trim().replace(/\/+$/, '') : null;

  if (path) {
    if (!insideDesignRoots(path)) return NextResponse.json({ error: 'Not a Design server folder' }, { status: 400 });
    try {
      const meta = await (await dropboxForPath(path)).filesGetMetadata({ path });
      if (meta.result['.tag'] !== 'folder') return NextResponse.json({ error: 'Not a folder' }, { status: 400 });
    } catch (e) {
      const info = dropboxErrorInfo(e);
      return NextResponse.json({ error: info.notFound ? 'This folder is not in Dropbox any more' : dropboxErrorMessage(e) }, { status: info.notFound ? 404 : 502 });
    }
  }

  const { data: project } = await admin.from('projects').select('id, code').eq('id', body.project_id).is('deleted_at', null).maybeSingle();
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  const { data: existing, error: readErr } = await admin.from('design_projects')
    .select('id, dropbox_folder_path, no_folder').eq('project_id', project.id).is('deleted_at', null).maybeSingle();
  if (readErr) {
    const missing = tableMissing(readErr) || /dropbox_folder_path|no_folder/.test(readErr.message ?? '');
    return NextResponse.json({ error: missing ? 'Folder matching is not ready — run migration 190_design_folder_links.sql.' : readErr.message }, { status: missing ? 409 : 500 });
  }
  const change = { dropbox_folder_path: path, no_folder: none && !path };

  let id: string;
  if (existing) {
    const { error } = await admin.from('design_projects').update({ ...change, updated_at: new Date().toISOString() }).eq('id', existing.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    id = existing.id;
  } else {
    // No design record yet: the project's deal is won, so its design starts as "Deal closed".
    const { data, error } = await admin.from('design_projects')
      .insert({ project_no: project.code, project_id: project.id, stage: 'deal_closed', created_by: user.id, ...change })
      .select('id').single();
    if (error) return NextResponse.json({ error: tableMissing(error) ? DESIGN_PROJECTS_NOT_READY : error.message }, { status: tableMissing(error) ? 409 : 500 });
    id = data.id;
  }
  await logAudit({
    actorId: user.id, action: 'design_project.folder_linked', projectId: project.id, resource: `design_project:${id}`,
    oldValue: existing ? { dropbox_folder_path: existing.dropbox_folder_path, no_folder: existing.no_folder } : null, newValue: change,
  });
  return NextResponse.json({ ok: true });
}
