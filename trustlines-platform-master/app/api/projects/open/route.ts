import { NextRequest, NextResponse } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { openQuickProject, parseQuickProject, PROJECT_OPEN_KEY, QuickOpenError } from '@/lib/projects/quickOpen';
import { loadRequiredFields } from '@/lib/settings/projectRequired';

// Projects → New project (short form): opens a won job — number, row, Dropbox folders.
// Not sent to the Trust System here (see /api/projects/[id]/send-to-trust).
export async function POST(req: NextRequest) {
  const { user, role, admin, deny } = await requireApiPage(PROJECT_OPEN_KEY);
  if (deny) return deny;
  // What is required: Settings → Project form (nothing by default).
  const parsed = parseQuickProject(await req.json().catch(() => null), await loadRequiredFields(admin));
  if (!parsed.ok) return NextResponse.json({ error: 'Fill these in', missing: parsed.errors }, { status: 400 });
  try {
    const project = await openQuickProject(admin, parsed.input, user.id, role);
    return NextResponse.json({ project });
  } catch (e) {
    if (e instanceof QuickOpenError) return NextResponse.json({ error: e.message, missing: e.errors }, { status: e.status });
    console.error('[projects/open]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not open the project' }, { status: 500 });
  }
}
