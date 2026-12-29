import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/permissions/requireApi';
import { MARKETING_MANAGE_ROLES } from '@/lib/marketing/roles';
import { logAudit } from '@/lib/audit/log';
import { loadAccessCode, parseAccessCode, parseLabel, setCodeFailure } from '@/lib/web-cms/accessCodes';
import { pingWebsite } from '@/lib/web-cms/revalidate';

// The code itself goes to the RPC and nowhere else: not to the audit log, the server log or the response.
export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireRole(MARKETING_MANAGE_ROLES);
  if (deny) return deny;

  const b = (await req.json().catch(() => null)) as { label?: unknown; code?: unknown } | null;
  const label = parseLabel(b?.label);
  if ('error' in label) return NextResponse.json({ error: label.error }, { status: 400 });
  const code = parseAccessCode(b?.code);
  if ('error' in code) return NextResponse.json({ error: code.error }, { status: 400 });

  const { data: id, error } = await admin.rpc('web_set_access_code', { p_id: null, p_label: label.label, p_code: code.code });
  if (error) {
    const f = setCodeFailure(error.code);
    return NextResponse.json({ error: f.error }, { status: f.status });
  }

  await logAudit({ actorId: user.id, action: 'web_access_code.created', resource: `web_access_code:${id}`, newValue: { label: label.label } });
  const [accessCode, refreshed] = await Promise.all([loadAccessCode(admin, id as string), pingWebsite()]);
  return NextResponse.json({ accessCode, refreshed }, { status: 201 });
}
