import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { dropboxForPath } from '@/lib/dropbox/client';
import { dropboxErrorMessage } from '@/lib/dropbox/errors';

// Live project files: a Dropbox change cursor for the project's folder (recursive). The browser
// long-polls Dropbox's notify endpoint with it ("changes: true/false" only — the cursor cannot read
// or list anything) and runs /api/dropbox/auto-sync the moment something lands in the folder.
export async function POST(req: NextRequest) {
  const { user, unauth } = await requireUser();
  if (!user) return unauth;
  const { projectId } = await req.json().catch(() => ({})) as { projectId?: string };
  if (!projectId) return NextResponse.json({ error: 'projectId required' }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data } = await admin.from('projects').select('dropbox_root_path').eq('id', projectId).is('deleted_at', null).maybeSingle();
  const root = (data as { dropbox_root_path?: string | null } | null)?.dropbox_root_path?.replace(/\/+$/, '');
  if (!root) return NextResponse.json({ cursor: null });
  try {
    const r = await (await dropboxForPath(root)).filesListFolderGetLatestCursor({ path: root, recursive: true, include_deleted: false });
    return NextResponse.json({ cursor: r.result.cursor });
  } catch (e) {
    return NextResponse.json({ error: dropboxErrorMessage(e) }, { status: 502 });
  }
}
