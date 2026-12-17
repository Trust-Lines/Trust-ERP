import { NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { failed, needs179, requireInstallations, run179 } from '@/lib/installations/access';
import { cleanPatch } from '@/lib/installations/validate';

const COLS = '*';  // every column (team_id arrives with migration 143)
const UUID = /^[0-9a-f-]{36}$/i;

/** Change cells of one register row. Body: { field: value, … }. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, admin, canEdit, deny } = await requireInstallations();
  if (deny) return deny;
  if (!canEdit) return NextResponse.json({ error: 'You can’t edit the installation plan' }, { status: 403 });
  if (!UUID.test(id)) return NextResponse.json({ error: 'Unknown row' }, { status: 400 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Nothing to save' }, { status: 400 });
  const clean = cleanPatch(body);
  if ('error' in clean) return NextResponse.json({ error: clean.error }, { status: 400 });
  if (!Object.keys(clean.patch).length) return NextResponse.json({ error: 'Nothing to save' }, { status: 400 });

  const { data: before } = await admin.from('installations').select(COLS).eq('id', id).maybeSingle();
  if (before?.deleted_at) return NextResponse.json({ error: 'This row is in the trash — restore it first' }, { status: 409 });
  const { data, error } = await admin.from('installations')
    .update({ ...clean.patch, updated_by: user.id, updated_at: new Date().toISOString() })
    .eq('id', id).select(COLS).maybeSingle();
  if (error) return failed(error);
  if (!data) return NextResponse.json({ error: 'Row not found' }, { status: 404 });
  return NextResponse.json({ row: data });
}

/** Delete = into the page's trash (migration 179): never really deleted, restorable from there. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, admin, canEdit, deny } = await requireInstallations();
  if (deny) return deny;
  if (!canEdit) return NextResponse.json({ error: 'You can’t edit the installation plan' }, { status: 403 });
  if (!UUID.test(id)) return NextResponse.json({ error: 'Unknown row' }, { status: 400 });
  const { data, error } = await admin.from('installations')
    .update({ deleted_at: new Date().toISOString(), deleted_by: user.id })
    .eq('id', id).is('deleted_at', null).select('id, project_no, status').maybeSingle();
  if (error) return needs179(error) ? run179() : failed(error);
  if (!data) return NextResponse.json({ error: 'Row not found' }, { status: 404 });
  await logAudit({ actorId: user.id, action: 'installation.trashed', resource: `installation:${id}`, oldValue: { project_no: data.project_no, status: data.status } });
  return NextResponse.json({ ok: true });
}
