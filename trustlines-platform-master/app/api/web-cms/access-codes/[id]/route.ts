import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/permissions/requireApi';
import { MARKETING_MANAGE_ROLES } from '@/lib/marketing/roles';
import { logAudit } from '@/lib/audit/log';
import { loadAccessCode, parseIds, parseLabel, setCodeProjects } from '@/lib/web-cms/accessCodes';
import { pingWebsite } from '@/lib/web-cms/revalidate';

type Params = { params: Promise<{ id: string }> };

// Label, on/off, end date and the private projects it opens. The code itself is changed in ./code.
export async function PATCH(req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireRole(MARKETING_MANAGE_ROLES);
  if (deny) return deny;
  const { id } = await params;
  if ('error' in parseIds([id])) return NextResponse.json({ error: 'Access code not found' }, { status: 404 });
  const b = (await req.json().catch(() => null)) as
    { label?: unknown; is_active?: unknown; expires_at?: unknown; projectIds?: unknown } | null;

  const patch: Record<string, unknown> = {};
  if (b?.label !== undefined) {
    const parsed = parseLabel(b.label);
    if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    patch.label = parsed.label;
  }
  if (typeof b?.is_active === 'boolean') patch.is_active = b.is_active;
  if (b?.expires_at === null) patch.expires_at = null;
  else if (b?.expires_at !== undefined) {
    const time = typeof b.expires_at === 'string' ? Date.parse(b.expires_at) : NaN;
    if (Number.isNaN(time)) return NextResponse.json({ error: 'Invalid end date' }, { status: 400 });
    patch.expires_at = new Date(time).toISOString();
  }
  let projectIds: string[] | undefined;
  if (b?.projectIds !== undefined) {
    const parsed = parseIds(b.projectIds);
    if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    projectIds = parsed.ids;
  }
  if (!Object.keys(patch).length && !projectIds) return NextResponse.json({ error: 'No changes given' }, { status: 400 });

  const before = await loadAccessCode(admin, id);
  if (!before) return NextResponse.json({ error: 'Access code not found' }, { status: 404 });

  if (Object.keys(patch).length) {
    const { error } = await admin.from('web_access_codes').update(patch).eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const linkError = projectIds ? await setCodeProjects(admin, id, projectIds) : null;

  await logAudit({
    actorId: user.id, action: 'web_access_code.updated', resource: `web_access_code:${id}`,
    newValue: { ...patch, ...(projectIds && !linkError ? { project_ids: projectIds } : {}) },
  });
  const [accessCode, refreshed] = await Promise.all([loadAccessCode(admin, id), pingWebsite()]);
  if (linkError) return NextResponse.json({ error: `Projects not saved: ${linkError}` }, { status: 500 });
  return NextResponse.json({ accessCode, refreshed });
}

// The links in web_project_access go with it (on delete cascade).
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireRole(MARKETING_MANAGE_ROLES);
  if (deny) return deny;
  const { id } = await params;
  if ('error' in parseIds([id])) return NextResponse.json({ error: 'Access code not found' }, { status: 404 });
  const { data, error } = await admin.from('web_access_codes').delete().eq('id', id).select('label').maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Access code not found' }, { status: 404 });
  await logAudit({ actorId: user.id, action: 'web_access_code.deleted', resource: `web_access_code:${id}`, oldValue: { label: data.label } });
  const refreshed = await pingWebsite();
  return NextResponse.json({ success: true, refreshed });
}
