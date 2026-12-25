import { NextResponse } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { canAccessProject } from '@/lib/permissions/projectAccess';
import { PROJECT_TO_TRUST_KEY, sendProjectToTrust } from '@/lib/projects/quickOpen';

type Params = { params: Promise<{ id: string }> };

// Project page → Send to Trust: opens the project in the Trust System for the Trust Lines team.
// Needs the Roles-page switch and the project itself (same visibility as the project page).
export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const { user, role, admin, deny } = await requireApiPage(PROJECT_TO_TRUST_KEY);
  if (deny) return deny;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(await canAccessProject(id, user.id, role))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const r = await sendProjectToTrust(admin, id, user.id);
  if (!r.ok) return NextResponse.json({ error: r.error, missing: r.missing }, { status: r.status });
  return NextResponse.json({ ok: true, existed: r.existed });
}
