import { NextResponse } from 'next/server';
import { requireTlinesDashboard } from '@/lib/keyClients/access';
import { getRolePermissions } from '@/lib/permissions/server';
import { seesAllProjects } from '@/lib/permissions/ownProjects';
import { boardRightAllowed } from '@/lib/board/assignAccess';
import { logAudit } from '@/lib/audit/log';
import { projectNumber } from '@/lib/keyClients/match';
import { loadTrustProjects } from '@/lib/trust/board';
import { BOARD_STAGE_LABEL, isBoardStage } from '@/lib/board/stageOverride';
import {
  BOARD_PLACEMENT_KEY, PLACEMENT_COLS, PROMPT_STAGES, cleanPlacementCode, loadPlacements, pendingPrompts, rowToPlacement, tableMissingMsg,
} from '@/lib/board/placements';

// Put a Sales deal on the T-Lines board as its own card (board_deal_placements, migration 197).
//   GET    ?kind=opportunity&id=…        the deal, the Trust projects and plan rows with its digits, its placement
//   GET    ?prompts=1                    deals moved to Ready to start / Deal closed nobody decided on yet
//   POST   { kind, id, action: 'place', code, stage, trustProjectNos, installIds, note, writeCode }
//   POST   { kind, id, action: 'dismiss', note }      "Not on the board": stop asking about it
//   DELETE ?kind=…&id=…                  off the board again (or ask again after a dismissal)
// Who: Roles page → "Add deals to the T-Lines board" (GM and ops manager until set separately), or a
// Coordinator (Team → profiles.sees_all_projects). Nothing money-related is read or returned.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABLE = { opportunity: 'opportunities', potential: 'prospect_potentials' } as const;
type Kind = keyof typeof TABLE;
const isKind = (v: unknown): v is Kind => v === 'opportunity' || v === 'potential';

async function access() {
  const a = await requireTlinesDashboard('page.dashboard');
  if (a.deny) return { ...a, denied: a.deny };
  const perms = await getRolePermissions(a.admin, a.role);
  if (boardRightAllowed(BOARD_PLACEMENT_KEY, a.role, perms, await seesAllProjects(a.user.id))) return { ...a, denied: null };
  return { ...a, denied: NextResponse.json({ error: 'You can’t add deals to the board' }, { status: 403 }) };
}

const missing = (e: { message?: string; code?: string } | null) => !!e && (e.code === '42P01' || /board_deal_placements|board_prompt_at/.test(e.message ?? ''));

export async function GET(req: Request) {
  const a = await access();
  if (a.denied) return a.denied;
  const { admin } = a;
  const q = new URL(req.url).searchParams;

  if (q.get('prompts') === '1') {
    const { data, error } = await admin.from('opportunities')
      .select('id, title, brand, external_project_code, stage, region, board_prompt_at')
      .in('stage', PROMPT_STAGES as unknown as string[]).not('board_prompt_at', 'is', null).is('deleted_at', null)
      .order('board_prompt_at', { ascending: false }).limit(100);
    if (error) return missing(error) ? NextResponse.json({ deals: [], missingTable: true }) : NextResponse.json({ error: 'Could not read the deals' }, { status: 500 });
    const { list, missing: noTable } = await loadPlacements(admin);
    if (noTable) return NextResponse.json({ deals: [], missingTable: true });
    const deals = pendingPrompts((data ?? []) as { id: string }[], list);
    return NextResponse.json({ deals: deals.slice(0, 100), total: deals.length });
  }

  const kind = q.get('kind'), id = q.get('id') ?? '';
  if (!isKind(kind) || !UUID_RE.test(id)) return NextResponse.json({ error: 'Pick a deal' }, { status: 400 });
  // The CRM deal window: may this person add it, and is it on the board already (no Trust read).
  if (q.get('check') === '1') {
    const { data, error } = await admin.from('board_deal_placements').select('decision, code, stage').eq('deal_kind', kind).eq('deal_id', id).maybeSingle();
    return NextResponse.json({ ok: true, missingTable: missing(error), placement: data ?? null });
  }
  const { data: deal } = await admin.from(TABLE[kind]).select('id, title, brand, external_project_code, region, stage').eq('id', id).is('deleted_at', null).maybeSingle();
  if (!deal) return NextResponse.json({ error: 'Deal not found' }, { status: 404 });
  const no = projectNumber(deal.external_project_code);

  const [trust, installs, placement, others] = await Promise.all([
    no ? loadTrustProjects({ includeDone: true }) : Promise.resolve({ projects: [], error: null }),
    no ? admin.from('installations').select('id, project_no, project_name, branch, status, planned_start, deleted_at').ilike('project_no', `%${no}%`).limit(200) : Promise.resolve({ data: [] }),
    admin.from('board_deal_placements').select(PLACEMENT_COLS).eq('deal_kind', kind).eq('deal_id', id).maybeSingle(),
    admin.from('board_deal_placements').select('deal_id, code, trust_project_nos, install_ids').eq('decision', 'placed').neq('deal_id', id).limit(5000),
  ]);
  if (placement.error && missing(placement.error)) return NextResponse.json({ error: tableMissingMsg }, { status: 503 });
  // What another placed deal already took: shown, so one Trust project / plan row isn't on two cards.
  const takenBy = new Map<string, string>();
  for (const o of (others.data ?? []) as { code: string; trust_project_nos: string[]; install_ids: string[] }[]) {
    for (const t of o.trust_project_nos ?? []) takenBy.set(`t:${t.toUpperCase()}`, o.code);
    for (const i of o.install_ids ?? []) takenBy.set(`i:${i}`, o.code);
  }
  return NextResponse.json({
    deal: { id: deal.id, kind, title: deal.title, brand: deal.brand, code: deal.external_project_code, region: deal.region, stage: deal.stage },
    number: no,
    suggestedCode: cleanPlacementCode(deal.external_project_code?.replace(/^(ST|PS|DS)(NE|SE|NW|W|HQ|TC)?\s*/i, '')) ,
    trustError: trust.error ?? null,
    trust: trust.projects.filter(p => projectNumber(p.projectNo) === no).map(p => ({
      projectNo: p.projectNo, name: p.name, address: p.address, status: p.status ?? null, takenBy: takenBy.get(`t:${p.projectNo.toUpperCase()}`) ?? null,
    })),
    installs: ((installs.data ?? []) as { id: string; project_no: string | null; project_name: string | null; branch: string | null; status: string | null; planned_start: string | null; deleted_at?: string | null }[])
      .filter(i => !i.deleted_at && projectNumber(i.project_no) === no)
      .map(i => ({ id: i.id, projectNo: i.project_no, name: i.project_name, branch: i.branch, status: i.status, plannedStart: i.planned_start, takenBy: takenBy.get(`i:${i.id}`) ?? null })),
    placement: placement.data ? rowToPlacement(placement.data) : null,
  });
}

export async function POST(req: Request) {
  const a = await access();
  if (a.denied) return a.denied;
  const { admin, user } = a;
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const kind = body?.kind, id = typeof body?.id === 'string' ? body.id : '';
  if (!isKind(kind) || !UUID_RE.test(id)) return NextResponse.json({ error: 'Pick a deal' }, { status: 400 });
  const action = body?.action;
  if (action !== 'place' && action !== 'dismiss') return NextResponse.json({ error: 'Pick what to do' }, { status: 400 });
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) || null : null;

  const { data: deal } = await admin.from(TABLE[kind]).select('id, title, external_project_code, region').eq('id', id).is('deleted_at', null).maybeSingle();
  if (!deal) return NextResponse.json({ error: 'Deal not found' }, { status: 404 });
  const { data: before, error: readErr } = await admin.from('board_deal_placements').select(PLACEMENT_COLS).eq('deal_kind', kind).eq('deal_id', id).maybeSingle();
  if (readErr) return missing(readErr) ? NextResponse.json({ error: tableMissingMsg }, { status: 503 }) : NextResponse.json({ error: 'Could not save' }, { status: 500 });

  const now = new Date().toISOString();
  let row: Record<string, unknown>;
  if (action === 'dismiss') {
    row = { deal_kind: kind, deal_id: id, decision: 'dismissed', code: null, stage: null, trust_project_nos: [], install_ids: [], note, placed_by: user.id, placed_at: now, updated_at: now };
  } else {
    const code = cleanPlacementCode(body?.code);
    if (!code) return NextResponse.json({ error: 'Type the job’s code (letters, digits and dashes, e.g. 12P-W-ST2)' }, { status: 400 });
    if (!isBoardStage(body?.stage)) return NextResponse.json({ error: 'Pick the board stage' }, { status: 400 });
    if (!deal.region) return NextResponse.json({ error: 'Set the deal’s region first — the board puts the card in that branch' }, { status: 400 });
    const asList = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map(s => s.trim()).filter(Boolean).slice(0, max) : []);
    const trustNos = [...new Set(asList(body?.trustProjectNos, 20).map(s => s.toUpperCase()))].filter(s => /^[0-9A-Z][0-9A-Z -]{0,23}$/.test(s));
    const installIds = [...new Set(asList(body?.installIds, 20))].filter(s => UUID_RE.test(s));
    // Only rows of this job: the same digits as the deal's number or the code.
    const nos = new Set([projectNumber(deal.external_project_code), projectNumber(code)].filter(Boolean));
    if (trustNos.some(t => !nos.has(projectNumber(t)))) return NextResponse.json({ error: 'A Trust project of another number was picked' }, { status: 400 });
    if (installIds.length) {
      const { data: rows } = await admin.from('installations').select('id, project_no').in('id', installIds);
      if ((rows ?? []).length !== installIds.length || (rows ?? []).some((r: { project_no: string | null }) => !nos.has(projectNumber(r.project_no))))
        return NextResponse.json({ error: 'An installation plan row of another number was picked' }, { status: 400 });
    }
    row = { deal_kind: kind, deal_id: id, decision: 'placed', code, stage: body!.stage, trust_project_nos: trustNos, install_ids: installIds, note, placed_by: user.id, placed_at: before?.placed_at ?? now, updated_at: now };
  }
  const { error } = await admin.from('board_deal_placements').upsert(row, { onConflict: 'deal_kind,deal_id' });
  if (error) return missing(error) ? NextResponse.json({ error: tableMissingMsg }, { status: 503 }) : NextResponse.json({ error: 'Could not save' }, { status: 500 });

  // "Use this code on the deal too": the CRM's Project# becomes the board code.
  let codeWritten = false;
  if (action === 'place' && body?.writeCode === true && deal.external_project_code !== row.code) {
    const { error: e } = await admin.from(TABLE[kind]).update({ external_project_code: row.code }).eq('id', id);
    codeWritten = !e;
    if (codeWritten) await logAudit({ actorId: user.id, action: `${kind}.code_set`, resource: `${kind}:${id}`, oldValue: { external_project_code: deal.external_project_code }, newValue: { external_project_code: row.code, via: 'board placement' } });
  }
  await logAudit({
    actorId: user.id, action: action === 'place' ? 'board.deal_placed' : 'board.deal_dismissed', resource: `${kind}:${id}`,
    oldValue: before ?? null,
    newValue: action === 'place' ? { code: row.code, stage: BOARD_STAGE_LABEL[row.stage as keyof typeof BOARD_STAGE_LABEL], trust_project_nos: row.trust_project_nos, install_ids: row.install_ids, note } : { decision: 'dismissed', note },
  });
  return NextResponse.json({ ok: true, codeWritten });
}

export async function DELETE(req: Request) {
  const a = await access();
  if (a.denied) return a.denied;
  const { admin, user } = a;
  const q = new URL(req.url).searchParams;
  const kind = q.get('kind'), id = q.get('id') ?? '';
  if (!isKind(kind) || !UUID_RE.test(id)) return NextResponse.json({ error: 'Pick a deal' }, { status: 400 });
  const { data: before, error: readErr } = await admin.from('board_deal_placements').select(PLACEMENT_COLS).eq('deal_kind', kind).eq('deal_id', id).maybeSingle();
  if (readErr) return missing(readErr) ? NextResponse.json({ error: tableMissingMsg }, { status: 503 }) : NextResponse.json({ error: 'Could not remove' }, { status: 500 });
  if (!before) return NextResponse.json({ ok: true });
  const { error } = await admin.from('board_deal_placements').delete().eq('id', before.id);
  if (error) return NextResponse.json({ error: 'Could not remove' }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'board.deal_unplaced', resource: `${kind}:${id}`, oldValue: before, newValue: null });
  return NextResponse.json({ ok: true });
}
