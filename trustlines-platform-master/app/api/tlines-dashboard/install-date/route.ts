import { NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { requireInstallations } from '@/lib/installations/access';
import { projectNumber } from '@/lib/keyClients/match';
import { REGIONS } from '@/lib/regions';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Dashboard card → Installation date. The same date as T-Lines PM → Installation (installations,
// migration 142): setting it here writes that register's row for the project number (its planned
// start), and a date set there shows on the card. No row yet: one is added (Not Started,
// Tentative). Body: { projectNo, date: 'yyyy-mm-dd' | null, name?, region?, site? }.
// Who: whoever may edit the installation plan (page.installation + edit.installation).
export async function PUT(req: Request) {
  const { user, admin, canEdit, deny } = await requireInstallations();
  if (deny) return deny;
  if (!canEdit) return NextResponse.json({ error: 'You can’t edit the installation plan' }, { status: 403 });

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const no = typeof body?.projectNo === 'string' ? body.projectNo.replace(/^#/, '').trim() : '';
  if (!/^\d{1,8}$/.test(no)) return NextResponse.json({ error: 'This card has no project number' }, { status: 400 });
  const date = body?.date === null || body?.date === '' ? null : typeof body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : undefined;
  if (date === undefined) return NextResponse.json({ error: 'Pick a date' }, { status: 400 });
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

  const { data: found, error } = await admin.from('installations').select('id, project_no, planned_start, planned_finish, status').ilike('project_no', `%${no}%`).limit(50);
  if (error) return NextResponse.json({ error: 'The installation plan isn’t set up yet (migration 142)' }, { status: 503 });
  const rows = ((found ?? []) as any[]).filter(r => projectNumber(String(r.project_no ?? '').replace(/^#+\s*/, '')) === no);
  // The row the card shows: the first not completed (earliest start), else the first.
  const open = rows.filter(r => r.status !== 'Completed').sort((a, b) => String(a.planned_start ?? '9').localeCompare(String(b.planned_start ?? '9')));
  const target = open[0] ?? rows[0] ?? null;
  const now = new Date().toISOString();

  if (target) {
    const patch: Record<string, unknown> = { planned_start: date, updated_by: user.id, updated_at: now };
    if (date && target.planned_finish && target.planned_finish < date) patch.planned_finish = null;
    const { error: e } = await admin.from('installations').update(patch).eq('id', target.id);
    if (e) return NextResponse.json({ error: 'Could not save the date' }, { status: 500 });
    await logAudit({ actorId: user.id, action: 'installation.date_set', resource: `installation:${target.id}`, oldValue: { planned_start: target.planned_start }, newValue: { planned_start: date, via: 'dashboard card' } });
    return NextResponse.json({ ok: true, id: target.id, date });
  }
  if (!date) return NextResponse.json({ ok: true, date: null });

  const branch = REGIONS.find(r => r.code === body?.region)?.dropboxShort ?? null;
  const { data: last } = await admin.from('installations').select('sort_order').order('sort_order', { ascending: false }).limit(1).maybeSingle();
  const { data: made, error: e2 } = await admin.from('installations').insert({
    project_no: `#${no}`, project_name: text(body?.name, 120), branch, city_state: text(body?.site, 200),
    planned_start: date, status: 'Not Started', confidence: 'Tentative',
    sort_order: ((last as { sort_order?: number } | null)?.sort_order ?? 0) + 1, created_by: user.id, updated_by: user.id,
  }).select('id').single();
  if (e2) return NextResponse.json({ error: 'Could not add it to the installation plan' }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'installation.created', resource: `installation:${made.id}`, newValue: { project_no: `#${no}`, planned_start: date, via: 'dashboard card' } });
  return NextResponse.json({ ok: true, id: made.id, date, created: true });
}
