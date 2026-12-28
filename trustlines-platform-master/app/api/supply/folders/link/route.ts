import { NextRequest, NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { dropboxForPath } from '@/lib/dropbox/client';
import { dropboxErrorInfo, dropboxErrorMessage } from '@/lib/dropbox/errors';
import { insideSupplyRoots, requireSupplyFolders } from '@/lib/supply/folders';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Supply Folder matching → Link / No folder / Unlink: the project's Supply folder in the team Dropbox
// (projects.dropbox_root_path — Files tab, document sync and signatures use it) + the decision in
// dropbox_project_links + audit. Nothing in Dropbox is created, moved or renamed.
// { project_id, path }        this is the project's folder (checked in Dropbox first)
// { project_id, none: true }  the project has no Supply folder
// { project_id }              forget the link
export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireSupplyFolders();
  if (deny) return deny;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (typeof body.project_id !== 'string' || !UUID.test(body.project_id)) return NextResponse.json({ error: 'Bad project' }, { status: 400 });
  const { data: proj } = await admin.from('projects').select('id, code, dropbox_root_path').eq('id', body.project_id).is('deleted_at', null).maybeSingle();
  if (!proj) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  const base = { actorId: user.id, projectId: proj.id, resource: proj.code, oldValue: { path: proj.dropbox_root_path } };
  const now = new Date().toISOString();

  if (typeof body.path === 'string' && body.path.trim()) {
    const raw = body.path.trim().replace(/\/+$/, '');
    if (!insideSupplyRoots(raw)) return NextResponse.json({ error: 'Not a Supply project folder' }, { status: 400 });
    let real: string;
    try {
      const meta = await (await dropboxForPath(raw)).filesGetMetadata({ path: raw });
      if (meta.result['.tag'] !== 'folder') return NextResponse.json({ error: 'Not a folder' }, { status: 400 });
      real = meta.result.path_display ?? raw;
    } catch (e) {
      const info = dropboxErrorInfo(e);
      return NextResponse.json({ error: info.notFound ? 'This folder is not in Dropbox any more' : dropboxErrorMessage(e) }, { status: info.notFound ? 404 : 502 });
    }
    const { data: taken } = await admin.from('projects').select('code').ilike('dropbox_root_path', real.replace(/[\\%_]/g, '\\$&')).neq('id', proj.id).is('deleted_at', null).limit(1);
    if (taken?.length) return NextResponse.json({ error: `This folder is already ${taken[0].code}'s` }, { status: 409 });
    const { error } = await admin.from('projects').update({ dropbox_root_path: real }).eq('id', proj.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await admin.from('dropbox_project_links').upsert({ project_id: proj.id, status: 'confirmed', path: real, decided_by: user.id, decided_at: now, note: null });
    await logAudit({ ...base, action: 'project.dropbox_relinked', newValue: { path: real, via: 'supply_folder_matching' } });
    return NextResponse.json({ ok: true, path: real });
  }
  if (body.none === true) {
    await admin.from('dropbox_project_links').upsert({ project_id: proj.id, status: 'no_folder', path: null, decided_by: user.id, decided_at: now, note: null });
    await logAudit({ ...base, action: 'project.dropbox_no_folder' });
    return NextResponse.json({ ok: true });
  }
  const { error } = await admin.from('projects').update({ dropbox_root_path: null }).eq('id', proj.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await admin.from('dropbox_project_links').delete().eq('project_id', proj.id);
  await logAudit({ ...base, action: 'project.dropbox_unlinked' });
  return NextResponse.json({ ok: true });
}
