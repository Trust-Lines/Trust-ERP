import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/permissions/requireApi';
import { MARKETING_MANAGE_ROLES, MARKETING_WRITE_ROLES, MARKETING_READ_ROLES } from '@/lib/marketing/roles';
import { logAudit } from '@/lib/audit/log';
import { parseProjectPayload } from '@/lib/web-cms/projectPayload';
import { checkAccessCodes, parsePrivacy, privacyAudit, privacyColumns, setProjectCodes } from '@/lib/web-cms/accessCodes';
import { parseRegion } from '@/lib/web-cms/regions';
import { pingWebsite } from '@/lib/web-cms/revalidate';
import { checkWorkTypes, parseWorkTypeSlugs } from '@/lib/web-cms/workTypes';

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { admin, deny } = await requireRole(MARKETING_READ_ROLES);
  if (deny) return deny;
  const { id } = await params;
  const { data: project, error } = await admin.from('web_projects').select('*').eq('id', id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const [photos, sections] = await Promise.all([
    admin.from('web_project_photos').select('*').eq('project_id', id).order('sort_order'),
    admin.from('web_project_sections').select('*').eq('project_id', id).order('sort_order'),
  ]);
  return NextResponse.json({ project, photos: photos.data ?? [], sections: sections.data ?? [] });
}

// Full save: project fields + the complete ordered gallery + the complete ordered sections.
// New child rows are inserted first, old ones removed after, so a failed insert never leaves the
// project without its photos/sections.
export async function PUT(req: NextRequest, { params }: Params) {
  const { user, role, admin, deny } = await requireRole(MARKETING_WRITE_ROLES);
  if (deny) return deny;
  const { id } = await params;

  const body = await req.json().catch(() => null);
  const parsed = parseProjectPayload(body);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { data: existing } = await admin.from('web_projects').select('*').eq('id', id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // workTypes is optional: omitted = column untouched. A retired (inactive) type already on this
  // project may stay; new picks must be active.
  const wt = parseWorkTypeSlugs((body as { workTypes?: unknown } | null)?.workTypes);
  if ('error' in wt) return NextResponse.json({ error: wt.error }, { status: 400 });
  if (wt.slugs) {
    const bad = await checkWorkTypes(admin, wt.slugs, (existing.work_types as string[] | undefined) ?? []);
    if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  }

  // privacy is optional: omitted = is_private and the code links stay as they are. marketing_pr edits
  // project content but may not decide who sees a private project.
  const pv = parsePrivacy((body as { privacy?: unknown } | null)?.privacy);
  if ('error' in pv) return NextResponse.json({ error: pv.error }, { status: 400 });
  const privacy = pv.privacy;
  if (privacy) {
    if (!MARKETING_MANAGE_ROLES.includes(role)) return NextResponse.json({ error: 'You cannot change who sees this project' }, { status: 403 });
    const bad = privacy.isPrivate ? await checkAccessCodes(admin, privacy.codeIds) : null;
    if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  }

  const { data: project, error } = await admin.from('web_projects')
    .update({ ...parsed.project, ...(wt.slugs ? { work_types: wt.slugs } : {}), ...privacyColumns(privacy, 'region' in existing) }).eq('id', id).select('*').single();
  if (error) {
    const dup = error.code === '23505';
    return NextResponse.json({ error: dup ? 'That slug is already used by another project' : error.message }, { status: dup ? 409 : 500 });
  }

  // Links are only touched while the project is private, so switching back to private restores them.
  if (privacy?.isPrivate) {
    const e = await setProjectCodes(admin, id, privacy.codeIds);
    if (e) return NextResponse.json({ error: `Could not save the access codes: ${e}` }, { status: 500 });
  }

  for (const [table, rows] of [
    ['web_project_photos', parsed.photos],
    ['web_project_sections', parsed.sections],
  ] as const) {
    const { data: old } = await admin.from(table).select('id').eq('project_id', id);
    const oldIds = (old ?? []).map((r: { id: string }) => r.id);
    if (rows.length) {
      const { error: e } = await admin.from(table).insert(rows.map((x, i) => ({ ...x, project_id: id, sort_order: i })));
      if (e) return NextResponse.json({ error: `Could not save ${table}: ${e.message}` }, { status: 500 });
    }
    if (oldIds.length) await admin.from(table).delete().in('id', oldIds);
  }

  await logAudit({ actorId: user.id, action: 'web_project.updated', resource: `web_project:${id}`, newValue: { title: parsed.project.title, is_published: parsed.project.is_published, ...privacyAudit(privacy) } });
  const refreshed = await pingWebsite();
  return NextResponse.json({ project, refreshed });
}

// Quick toggles from the list (publish / unpublish, sort order, region) without resending the whole project.
export async function PATCH(req: NextRequest, { params }: Params) {
  const { user, role, admin, deny } = await requireRole(MARKETING_WRITE_ROLES);
  if (deny) return deny;
  const { id } = await params;
  const b = (await req.json().catch(() => null)) as { is_published?: unknown; sort_order?: unknown; region?: unknown } | null;
  const patch: Record<string, unknown> = {};
  if (typeof b?.is_published === 'boolean') patch.is_published = b.is_published;
  if (typeof b?.sort_order === 'number' && Number.isInteger(b.sort_order)) patch.sort_order = b.sort_order;
  const rg = parseRegion(b?.region);
  if ('error' in rg) return NextResponse.json({ error: rg.error }, { status: 400 });
  if (rg.region !== undefined) {
    if (!MARKETING_MANAGE_ROLES.includes(role)) return NextResponse.json({ error: 'You cannot change the region' }, { status: 403 });
    patch.region = rg.region;
  }
  if (!Object.keys(patch).length) return NextResponse.json({ error: 'No changes given' }, { status: 400 });

  const { data, error } = await admin.from('web_projects').update(patch).eq('id', id).select('*').single();
  if (error?.code === '23514' && patch.region) return NextResponse.json({ error: 'Only private projects can have a region' }, { status: 400 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'web_project.updated', resource: `web_project:${id}`, newValue: patch });
  const refreshed = await pingWebsite();
  return NextResponse.json({ project: data, refreshed });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireRole(MARKETING_WRITE_ROLES);
  if (deny) return deny;
  const { id } = await params;
  const { error } = await admin.from('web_projects').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'web_project.deleted', resource: `web_project:${id}` });
  const refreshed = await pingWebsite();
  return NextResponse.json({ success: true, refreshed });
}
