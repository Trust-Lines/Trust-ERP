import { NextRequest, NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import {
  DESIGN_PROJECTS_NOT_READY, DESIGN_PROJECT_COLS, designPatch, isUuid, requireDesignEditor, tableMissing,
} from '@/lib/design/projectsApi';

type Ctx = { params: Promise<{ id: string }> };

// Design → Projects: change a design's stage, designers, type, notes …
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { user, admin, deny } = await requireDesignEditor();
  if (deny) return deny;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const { patch, error } = designPatch(body);
  if (error) return NextResponse.json({ error }, { status: 400 });
  if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });

  const { data: old, error: readErr } = await admin.from('design_projects').select(DESIGN_PROJECT_COLS).eq('id', id).is('deleted_at', null).maybeSingle();
  if (readErr) return NextResponse.json({ error: tableMissing(readErr) ? DESIGN_PROJECTS_NOT_READY : readErr.message }, { status: tableMissing(readErr) ? 409 : 500 });
  if (!old) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const now = new Date().toISOString();
  const update: Record<string, unknown> = { ...patch, updated_at: now };
  if (patch.stage && patch.stage !== old.stage) update.stage_changed_at = now;
  const { data, error: upErr } = await admin.from('design_projects').update(update).eq('id', id).select(DESIGN_PROJECT_COLS).single();
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

  const oldValue = Object.fromEntries(Object.keys(patch).map(k => [k, (old as Record<string, unknown>)[k]]));
  await logAudit({ actorId: user.id, action: 'design_project.updated', projectId: old.project_id, resource: `design_project:${id}`, oldValue, newValue: patch });
  return NextResponse.json({ design: data });
}

// Soft delete — the row stays in the table with deleted_at set.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { user, admin, deny } = await requireDesignEditor();
  if (deny) return deny;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data: old } = await admin.from('design_projects').select('id, project_no, project_id').eq('id', id).is('deleted_at', null).maybeSingle();
  if (!old) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { error } = await admin.from('design_projects').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'design_project.deleted', projectId: old.project_id, resource: `design_project:${id}`, oldValue: old });
  return NextResponse.json({ ok: true });
}
