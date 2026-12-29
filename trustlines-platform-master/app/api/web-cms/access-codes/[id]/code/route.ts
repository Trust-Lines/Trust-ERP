import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/permissions/requireApi';
import { MARKETING_MANAGE_ROLES } from '@/lib/marketing/roles';
import { logAudit } from '@/lib/audit/log';
import { parseAccessCode, parseIds, setCodeFailure } from '@/lib/web-cms/accessCodes';
import { pingWebsite } from '@/lib/web-cms/revalidate';

type Params = { params: Promise<{ id: string }> };

// Replaces the code. The old one stops working at once; label, end date and projects stay.
export async function PUT(req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireRole(MARKETING_MANAGE_ROLES);
  if (deny) return deny;
  const { id } = await params;
  // Checked here because the RPC would CREATE a code if it were ever handed an empty id.
  if ('error' in parseIds([id])) return NextResponse.json({ error: 'Access code not found' }, { status: 404 });

  const b = (await req.json().catch(() => null)) as { code?: unknown } | null;
  const code = parseAccessCode(b?.code);
  if ('error' in code) return NextResponse.json({ error: code.error }, { status: 400 });

  // An empty label keeps the current one.
  const { error } = await admin.rpc('web_set_access_code', { p_id: id, p_label: null, p_code: code.code });
  if (error) {
    const f = setCodeFailure(error.code);
    return NextResponse.json({ error: f.error }, { status: f.status });
  }

  await logAudit({ actorId: user.id, action: 'web_access_code.code_changed', resource: `web_access_code:${id}` });
  const refreshed = await pingWebsite();
  return NextResponse.json({ success: true, refreshed });
}
