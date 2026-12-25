import { NextResponse } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { logAudit } from '@/lib/audit/log';
import {
  APP_SETTINGS_NOT_READY, PROJECT_REQUIRED_KEY, REQUIRED_SETTING, cleanRequired, loadRequiredFields,
} from '@/lib/settings/projectRequired';

// Settings → Project form: which fields the short New project form and Send to Trust require.
// Who may: the "Choose required project fields" switch (Roles page; GM until set).
// GET → { required }    PUT { required: string[] } → saves the whole list.

export async function GET() {
  const { admin, deny } = await requireApiPage(PROJECT_REQUIRED_KEY);
  if (deny) return deny;
  return NextResponse.json({ required: await loadRequiredFields(admin) });
}

export async function PUT(req: Request) {
  const { user, admin, deny } = await requireApiPage(PROJECT_REQUIRED_KEY);
  if (deny) return deny;
  const body = await req.json().catch(() => null) as { required?: unknown } | null;
  if (!body || !Array.isArray(body.required)) return NextResponse.json({ error: 'required must be a list' }, { status: 400 });
  const required = cleanRequired(body.required);
  const before = await loadRequiredFields(admin);
  const { error } = await admin.from('app_settings').upsert(
    { key: REQUIRED_SETTING, value: required, updated_by: user.id, updated_at: new Date().toISOString() },
    { onConflict: 'key' },
  );
  if (error) {
    const missing = error.code === '42P01' || error.code === 'PGRST205' || /app_settings/.test(error.message ?? '');
    return NextResponse.json({ error: missing ? APP_SETTINGS_NOT_READY : 'Could not save' }, { status: missing ? 503 : 500 });
  }
  await logAudit({ actorId: user.id, action: 'settings.project_required_fields', resource: `app_settings:${REQUIRED_SETTING}`, oldValue: { required: before }, newValue: { required } });
  return NextResponse.json({ required });
}
