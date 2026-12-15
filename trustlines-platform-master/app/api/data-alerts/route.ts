import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/permissions/requireApi';
import { runDataAlerts } from '@/lib/dataAlerts/run';
import { logAudit } from '@/lib/audit/log';

// Data Alerts page (migration 169): the General Manager / Ops Manager runs the checks now (POST)
// or marks an alert "It's fine" / brings it back (PATCH). The daily run is /api/cron/data-alerts.
const ADMINS = ['general_manager', 'ops_manager'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST() {
  const g = await requireRole(ADMINS, 'Only the General Manager or Ops Manager can run the data checks');
  if (g.deny) return g.deny;
  try {
    const report = await runDataAlerts(g.admin);
    // Logged like the automatic runs, so the dashboard shows when it was last checked.
    await g.admin.from('data_alert_runs').insert({ trigger: 'manual', found: report.found, opened: report.opened, resolved: report.resolved, skipped: report.skipped }).then(() => null, () => null);
    await logAudit({ actorId: g.user.id, action: 'data_alerts.run', resource: 'data_alerts', newValue: { ...report } });
    return NextResponse.json({ ok: true, ...report });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'The checks failed';
    console.error('[data-alerts.run]', message);
    return NextResponse.json({ error: message }, { status: /migration/.test(message) ? 503 : 500 });
  }
}

/** One alert, for the dashboard's alert walker (?alert=<id>). */
export async function GET(req: NextRequest) {
  const g = await requireRole(ADMINS, 'Only the General Manager or Ops Manager can see data alerts');
  if (g.deny) return g.deny;
  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!UUID.test(id)) return NextResponse.json({ error: 'Pick an alert' }, { status: 400 });
  const { data, error } = await g.admin.from('data_alerts').select('id, check_key, subject_key, title, body, details, resolved_at').eq('id', id).maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not load the alert' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'This alert no longer exists' }, { status: 404 });
  return NextResponse.json({ alert: data });
}

export async function PATCH(req: NextRequest) {
  const g = await requireRole(ADMINS, 'Only the General Manager or Ops Manager can change data alerts');
  if (g.deny) return g.deny;
  const body = await req.json().catch(() => null) as { id?: unknown; dismissed?: unknown } | null;
  const id = typeof body?.id === 'string' ? body.id : '';
  if (!UUID.test(id) || typeof body?.dismissed !== 'boolean') {
    return NextResponse.json({ error: 'Pick an alert and say whether it is fine' }, { status: 400 });
  }
  const dismissed = body.dismissed;
  const { data, error } = await g.admin.from('data_alerts')
    .update(dismissed ? { dismissed_at: new Date().toISOString(), dismissed_by: g.user.id } : { dismissed_at: null, dismissed_by: null })
    .eq('id', id).select('id, check_key, subject_key').maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not save. Try again.' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Alert not found' }, { status: 404 });
  await logAudit({
    actorId: g.user.id, action: dismissed ? 'data_alerts.dismissed' : 'data_alerts.restored',
    resource: `data_alert:${id}`, newValue: { check: data.check_key, subject: data.subject_key },
  });
  return NextResponse.json({ ok: true });
}
