import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/permissions/requireApi';
import { MARKETING_MANAGE_ROLES, MARKETING_WRITE_ROLES, MARKETING_READ_ROLES } from '@/lib/marketing/roles';
import { logAudit } from '@/lib/audit/log';
import { parseProjectPayload } from '@/lib/web-cms/projectPayload';
import { checkAccessCodes, parsePrivacy, setProjectCodes } from '@/lib/web-cms/accessCodes';
import { pingWebsite } from '@/lib/web-cms/revalidate';
import { checkWorkTypes, parseWorkTypeSlugs } from '@/lib/web-cms/workTypes';

export async function GET() {
  const { admin, deny } = await requireRole(MARKETING_READ_ROLES);
  if (deny) return deny;
  const { data, error } = await admin.from('web_projects').select('*')
    .order('sort_order', { ascending: true }).order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ projects: data ?? [] });
}

export async function POST(req: NextRequest) {
  const { user, role, admin, deny } = await requireRole(MARKETING_WRITE_ROLES);
  if (deny) return deny;

  const body = await req.json().catch(() => null);
  const parsed = parseProjectPayload(body);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  // workTypes is optional: omitted = column untouched (keeps saving working before migration 123 is applied).
  const wt = parseWorkTypeSlugs((body as { workTypes?: unknown } | null)?.workTypes);
  if ('error' in wt) return NextResponse.json({ error: wt.error }, { status: 400 });
  if (wt.slugs) {
    const bad = await checkWorkTypes(admin, wt.slugs);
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
    .insert({ ...parsed.project, ...(wt.slugs ? { work_types: wt.slugs } : {}), ...(privacy ? { is_private: privacy.isPrivate } : {}) }).select('*').single();
  if (error) {
    const dup = error.code === '23505';
    return NextResponse.json({ error: dup ? 'That slug is already used by another project' : error.message }, { status: dup ? 409 : 500 });
  }

  const pid = project.id as string;
  if (parsed.photos.length) {
    const { error: e } = await admin.from('web_project_photos')
      .insert(parsed.photos.map((x, i) => ({ ...x, project_id: pid, sort_order: i })));
    if (e) return NextResponse.json({ error: `Project saved, gallery failed: ${e.message}`, id: pid }, { status: 500 });
  }
  if (parsed.sections.length) {
    const { error: e } = await admin.from('web_project_sections')
      .insert(parsed.sections.map((x, i) => ({ ...x, project_id: pid, sort_order: i })));
    if (e) return NextResponse.json({ error: `Project saved, sections failed: ${e.message}`, id: pid }, { status: 500 });
  }

  if (privacy?.isPrivate) {
    const e = await setProjectCodes(admin, pid, privacy.codeIds);
    if (e) return NextResponse.json({ error: `Project saved, access codes failed: ${e}`, id: pid }, { status: 500 });
  }

  await logAudit({ actorId: user.id, action: 'web_project.created', resource: `web_project:${pid}`, newValue: { title: parsed.project.title, ...(privacy ? { is_private: privacy.isPrivate, access_code_ids: privacy.codeIds } : {}) } });
  const refreshed = await pingWebsite();
  return NextResponse.json({ project, refreshed }, { status: 201 });
}
