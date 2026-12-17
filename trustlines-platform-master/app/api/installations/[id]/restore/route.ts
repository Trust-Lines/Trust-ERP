import { NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { failed, needs179, requireInstallations, run179 } from '@/lib/installations/access';

// Installation plan → Trash → Restore: the row comes back as it was.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, admin, canEdit, deny } = await requireInstallations();
  if (deny) return deny;
  if (!canEdit) return NextResponse.json({ error: 'You can’t edit the installation plan' }, { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Unknown row' }, { status: 400 });
  const { data, error } = await admin.from('installations')
    .update({ deleted_at: null, deleted_by: null, updated_by: user.id, updated_at: new Date().toISOString() })
    .eq('id', id).not('deleted_at', 'is', null).select('*').maybeSingle();
  if (error) return needs179(error) ? run179() : failed(error);
  if (!data) return NextResponse.json({ error: 'Not in the trash' }, { status: 404 });
  await logAudit({ actorId: user.id, action: 'installation.restored', resource: `installation:${id}`, newValue: { project_no: data.project_no } });
  return NextResponse.json({ row: data });
}
