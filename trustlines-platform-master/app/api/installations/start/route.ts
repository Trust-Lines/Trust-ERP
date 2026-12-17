import { NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { failed, needs179, requireInstallations, run179 } from '@/lib/installations/access';
import { loadCandidates, plannedRowFor } from '@/lib/installations/fromBoard';
import { stageKey, typeKey } from '@/lib/installations/split';
import { projectNumber } from '@/lib/keyClients/match';

/* eslint-disable @typescript-eslint/no-explicit-any */

// "Add from projects": take a dashboard project (or some of its Trust types) into installation.
// Body: { projectNo: '492' | '417-STG2' (the Trust number, stage included), types: ['MILLWORK', …] | null (= every type left), start: 'yyyy-mm-dd' }.
// Its plan row that hasn't started yet is used (status → In Progress, types, start); else a new
// row is added In Progress. Those types move to the board's Installation step; the rest stay.
export async function POST(req: Request) {
  const { user, admin, canEdit, deny } = await requireInstallations();
  if (deny) return deny;
  if (!canEdit) return NextResponse.json({ error: 'You can’t edit the installation plan' }, { status: 403 });

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const no = typeof body?.projectNo === 'string' ? body.projectNo.replace(/^#/, '').trim() : '';
  const start = typeof body?.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.start) ? body.start : null;
  if (!no) return NextResponse.json({ error: 'Pick a project' }, { status: 400 });
  if (!start) return NextResponse.json({ error: 'Pick the installation start date' }, { status: 400 });
  const wanted = Array.isArray(body?.types) ? [...new Set((body!.types as unknown[]).filter((t): t is string => typeof t === 'string').map(typeKey))] : null;

  const { data, error } = await admin.from('installations').select('*').limit(5000);
  if (error) return failed(error);
  const rows = ((data ?? []) as any[]).filter(r => !r.deleted_at);
  const { candidates } = await loadCandidates(rows);
  const c = candidates.find(x => stageKey(x.projectNo) === stageKey(no));
  if (!c) return NextResponse.json({ error: `#${no} isn’t on the dashboard, or all its types are at installation already` }, { status: 404 });

  const left = c.types.filter(t => !t.onSite).map(t => t.key);
  const chosen = wanted === null ? left : wanted.filter(t => left.includes(t));
  if (c.types.length > 0 && chosen.length === 0) return NextResponse.json({ error: 'Pick at least one type' }, { status: 400 });
  // Every type, none at installation before → the whole project (no list).
  const types = c.types.length === 0 || (chosen.length === c.types.length) ? null : chosen;

  const now = new Date().toISOString();
  const shared = candidates.filter(x => projectNumber(x.projectNo) === projectNumber(no)).length > 1;
  const planned = plannedRowFor(rows, c.projectNo, shared) as any;
  let row: any;
  if (planned) {
    const patch: Record<string, unknown> = { status: 'In Progress', types, planned_start: start, updated_by: user.id, updated_at: now };
    if (planned.planned_finish && planned.planned_finish < start) patch.planned_finish = null;
    const res = await admin.from('installations').update(patch).eq('id', planned.id).select('*').single();
    if (res.error) return needs179(res.error) ? run179() : failed(res.error);
    row = res.data;
  } else {
    const { data: last } = await admin.from('installations').select('sort_order').order('sort_order', { ascending: false }).limit(1).maybeSingle();
    const res = await admin.from('installations').insert({
      project_no: `#${c.projectNo}`, project_name: c.name?.slice(0, 120) ?? null, branch: c.branch, city_state: c.address?.slice(0, 200) ?? null,
      planned_start: start, status: 'In Progress', confidence: 'Confirmed', types,
      sort_order: ((last as { sort_order?: number } | null)?.sort_order ?? 0) + 1, created_by: user.id, updated_by: user.id,
    }).select('*').single();
    if (res.error) return needs179(res.error) ? run179() : failed(res.error);
    row = res.data;
  }
  await logAudit({
    actorId: user.id, action: 'installation.started', resource: `installation:${row.id}`,
    oldValue: planned ? { status: planned.status, planned_start: planned.planned_start } : null,
    newValue: { project_no: row.project_no, types: types ?? 'all', planned_start: start, via: 'add from projects' },
  });
  return NextResponse.json({ row, created: !planned });
}
