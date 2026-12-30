import { NextResponse } from 'next/server';
import { requireTlinesDashboard } from '@/lib/keyClients/access';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { logAudit } from '@/lib/audit/log';
import { loadTrustProjects } from '@/lib/trust/board';
import { PARTIAL_SHIP_KEY, PARTIAL_SHIP_OWN_KEY, partialNotReady, withItemKeys } from '@/lib/board/partialShip';
import { keysFromPicks, rowToken } from '@/lib/board/partialShipToken';
import { NO_PF_ROLES } from '@/lib/production/access';
import { boardRightAllowed } from '@/lib/board/assignAccess';
import { seesAllProjects } from '@/lib/permissions/ownProjects';
import { projectNumber } from '@/lib/keyClients/match';

// Dashboard → card → Partial shipped (board_partial_shipments, migration 181).
//   POST  { projectNo, items: [row keys], shippedOn }       part of the project left
//   PATCH { id, action: 'arrived', date }                     the part arrived → Ready (as a part)
//   PATCH { id, action: 'join' }                              the rest arrived → one card in Ready
//   PATCH { id, action: 'cancel' }                            undo: the rows go back on the card
// Who: "Mark partial shipments" (Roles page; GM and ops until set) or a Coordinator (Team) — every
// project; "Mark partial shipments on own projects" (T-Lines PMs until set) — only where the person
// is the T-Lines PM. T-Lines PMs never see PF codes (AGENTS.md §2): they pick rows by tokens
// (lib/board/partialShipToken), turned back into the PF-code keys here.

const NO_RE = /^[0-9A-Z][0-9A-Z-]{0,15}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toISOString().slice(0, 10);

async function access() {
  const a = await requireTlinesDashboard('page.dashboard');
  if (a.deny) return { ...a, ownOnly: false, denied: a.deny };
  const perms = await getRolePermissions(a.admin, a.role);
  if (boardRightAllowed(PARTIAL_SHIP_KEY, a.role, perms, await seesAllProjects(a.user.id))) return { ...a, ownOnly: false, denied: null };
  if (pageAllowed(a.role, perms, PARTIAL_SHIP_OWN_KEY)) return { ...a, ownOnly: true, denied: null };
  return { ...a, ownOnly: false, denied: NextResponse.json({ error: 'You can’t mark partial shipments' }, { status: 403 }) };
}

/** Is this person the T-Lines PM of the project (our project with the number, or a card set to them)? */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ownsProject(admin: any, userId: string, projectNo: string, cardIds: string[]): Promise<boolean> {
  const no = projectNumber(projectNo) ?? projectNo;
  const { data: mine } = await admin.from('projects').select('code').eq('tlines_pm_id', userId).is('deleted_at', null).limit(2000);
  if ((mine ?? []).some((p: { code: string }) => projectNumber(p.code) === no)) return true;
  if (!cardIds.length) return false;
  const { data: set } = await admin.from('board_assignees').select('stage').eq('user_id', userId).in('item_id', cardIds).limit(50);
  return (set ?? []).some((a: { stage: string }) => a.stage.endsWith('tlines_pm'));
}
const notYours = () => NextResponse.json({ error: 'Only the project’s T-Lines PM (or a Coordinator) can mark this' }, { status: 403 });

const failed = (e: { code?: string; message?: string }) => {
  if (partialNotReady(e)) return NextResponse.json({ error: 'Partial shipping isn’t set up yet — run migration 181_board_partial_shipments.sql.' }, { status: 503 });
  console.error('[partial ship]', e.message);
  return NextResponse.json({ error: 'Could not save the partial shipment' }, { status: 500 });
};

// GET ?projectNo= → the PF codes of the project's rows, for the Partial shipped list only (GM
// 2026-12-29: T-Lines PMs may see PF codes in this list, nowhere else — so they are not in the
// board's data; the list asks for them when it opens). Keyed like the card's rows.
export async function GET(req: Request) {
  const { user, admin, denied, ownOnly, role } = await access();
  if (denied) return denied;
  const projectNo = (new URL(req.url).searchParams.get('projectNo') ?? '').trim().replace(/^#/, '').toUpperCase();
  if (!NO_RE.test(projectNo)) return NextResponse.json({ error: 'This card has no project number' }, { status: 400 });
  const trust = await loadTrustProjects({});
  const project = trust.projects.find(p => p.projectNo.toUpperCase() === projectNo);
  if (!project) return NextResponse.json({ pfCodes: {} });
  if (ownOnly && !(await ownsProject(admin, user.id, projectNo, [project.id]))) return notYours();
  const tokens = NO_PF_ROLES.has(role);
  const pfCodes = Object.fromEntries(withItemKeys(project.items).filter(i => i.pfCode).map(i => [tokens ? rowToken(projectNo, i.key) : i.key, i.pfCode]));
  return NextResponse.json({ pfCodes });
}

export async function POST(req: Request) {
  const { user, admin, denied, ownOnly } = await access();
  if (denied) return denied;
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const projectNo = typeof body?.projectNo === 'string' ? body.projectNo.trim().replace(/^#/, '').toUpperCase() : '';
  if (!NO_RE.test(projectNo)) return NextResponse.json({ error: 'This card has no project number' }, { status: 400 });
  const picks = Array.isArray(body?.items) ? [...new Set(body.items.filter((k): k is string => typeof k === 'string' && k.length <= 80))] : [];
  if (!picks.length) return NextResponse.json({ error: 'Pick the rows that shipped' }, { status: 400 });
  const shippedOn = typeof body?.shippedOn === 'string' && DAY_RE.test(body.shippedOn) ? body.shippedOn : today();
  if (shippedOn > today()) return NextResponse.json({ error: 'The ship date can’t be in the future' }, { status: 400 });

  // The rows must be this project's, and not all of them (that is a normal shipment).
  const trust = await loadTrustProjects({ fresh: true });
  const project = trust.projects.find(p => p.projectNo.toUpperCase() === projectNo);
  if (!project) return NextResponse.json({ error: trust.error ? `The Trust System couldn’t be read: ${trust.error}` : 'This project isn’t in the Trust System' }, { status: 400 });
  if (ownOnly && !(await ownsProject(admin, user.id, projectNo, [project.id]))) return notYours();
  const keys = new Set(withItemKeys(project.items).map(i => i.key));
  const picked = keysFromPicks(projectNo, picks, [...keys]);
  if (!picked) return NextResponse.json({ error: 'Some rows changed in the Trust System — reload and pick again' }, { status: 409 });
  if (picked.length >= keys.size) return NextResponse.json({ error: 'Every row is picked — that is the whole project shipping, not a part' }, { status: 400 });

  // The Trust project's id too (199), so a rename in Trust is followed; before 199 without it.
  const row = { project_no: projectNo, items: picked, shipped_on: shippedOn, created_by: user.id, updated_by: user.id };
  let { data, error } = await admin.from('board_partial_shipments').insert({ ...row, trust_project_id: project.id }).select('id').single();
  if (error && (error.code === '42703' || error.code === 'PGRST204')) ({ data, error } = await admin.from('board_partial_shipments').insert(row).select('id').single());
  if (error?.code === '23505') return NextResponse.json({ error: 'Part of this project is already shipped — join or undo that one first' }, { status: 409 });
  if (error) return failed(error);
  await logAudit({ actorId: user.id, action: 'board.partial_shipped', resource: `project_no:${projectNo}`, newValue: { id: data.id, rows: picked.length, of: keys.size, shippedOn } });
  return NextResponse.json({ ok: true, id: data.id });
}

export async function PATCH(req: Request) {
  const { user, admin, denied, ownOnly } = await access();
  if (denied) return denied;
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const id = typeof body?.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  const action = body?.action;
  if (!id || !['arrived', 'join', 'cancel'].includes(action as string)) return NextResponse.json({ error: 'What should happen?' }, { status: 400 });

  const { data: row, error: e0 } = await admin.from('board_partial_shipments')
    .select('id, project_no, items, shipped_on, arrived_on, closed_at').eq('id', id).maybeSingle();
  if (e0) return failed(e0);
  if (!row || row.closed_at) return NextResponse.json({ error: 'This partial shipment is already closed — reload the board' }, { status: 409 });
  if (ownOnly) {
    const trust = await loadTrustProjects({});
    const tp = trust.projects.find(p => p.projectNo.toUpperCase() === String(row.project_no).toUpperCase());
    if (!(await ownsProject(admin, user.id, row.project_no, [id, ...(tp ? [tp.id] : [])]))) return notYours();
  }
  const now = new Date().toISOString();

  if (action === 'arrived') {
    const date = typeof body?.date === 'string' && DAY_RE.test(body.date) ? body.date : today();
    if (date < row.shipped_on) return NextResponse.json({ error: 'It can’t arrive before it shipped' }, { status: 400 });
    const { error } = await admin.from('board_partial_shipments').update({ arrived_on: date, updated_by: user.id, updated_at: now }).eq('id', id);
    if (error) return failed(error);
    await logAudit({ actorId: user.id, action: 'board.partial_arrived', resource: `project_no:${row.project_no}`, newValue: { id, arrivedOn: date } });
    return NextResponse.json({ ok: true });
  }

  const reason = action === 'join' ? 'joined' : 'cancelled';
  const { error } = await admin.from('board_partial_shipments').update({ closed_at: now, close_reason: reason, updated_by: user.id, updated_at: now }).eq('id', id);
  if (error) return failed(error);
  // Joined: everything arrived — the project is one card again, in Ready For Installation.
  if (action === 'join') {
    const { data: before } = await admin.from('board_stage_overrides').select('stage, note').eq('project_no', row.project_no).maybeSingle();
    const note = 'Every part arrived (partial shipment joined)';
    const res = await admin.from('board_stage_overrides')
      .upsert({ project_no: row.project_no, stage: 'ready', note, set_by: user.id, set_at: now }, { onConflict: 'project_no' });
    if (res.error) console.error('[partial ship] stage not set:', res.error.message);
    else await logAudit({ actorId: user.id, action: 'board.stage_set', resource: `project_no:${row.project_no}`, oldValue: before ?? null, newValue: { stage: 'ready', label: 'Ready For Installation', note } });
  }
  await logAudit({ actorId: user.id, action: action === 'join' ? 'board.partial_joined' : 'board.partial_cancelled', resource: `project_no:${row.project_no}`, oldValue: { id, items: row.items, shippedOn: row.shipped_on, arrivedOn: row.arrived_on } });
  return NextResponse.json({ ok: true });
}
