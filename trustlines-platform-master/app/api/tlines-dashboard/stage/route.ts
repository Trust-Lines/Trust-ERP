import { NextResponse, after } from 'next/server';
import { PROJECT_NO_RE } from '@/lib/keyClients/match';
import { requireTlinesDashboard } from '@/lib/keyClients/access';
import { logAudit } from '@/lib/audit/log';
import { BOARD_STAGE_LABEL, isBoardStage } from '@/lib/board/stageOverride';
import { seesAllProjects } from '@/lib/permissions/ownProjects';
import { runDataAlertsLogged } from '@/lib/dataAlerts/trigger';
import { handOverToTrust, type HandoverResult } from '@/lib/board/handover';
import { opensInTrust } from '@/lib/board/handoverRule';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { PROJECT_TO_TRUST_KEY } from '@/lib/projects/quickOpenShared';

// TLines dashboard → card → Stage: a PM puts a project in a board stage by hand
// (board_stage_overrides, migration 166). Body: { projectNo, stage, note? } — stage null (or
// "auto") goes back to the board's own reckoning. Only our table is written; the Trust System,
// the deals and the installation plan stay as they are.
// Who: the dashboard managers (key client admins) and Coordinators (Team → "Coordinator",
// profiles.sees_all_projects) for any project; a PM (T-Lines PM / Trust Lines PM / project
// manager) for the projects they are the T-Lines PM of. Also what a card drag on the board calls.
const PM_ROLES = ['tlines_pm', 'trustlines_pm', 'project_manager'];

export async function PUT(req: Request) {
  const { user, role, admin, canManage, deny } = await requireTlinesDashboard('page.dashboard');
  if (deny) return deny;
  const anyProject = canManage || (await seesAllProjects(user.id));
  if (!anyProject && !PM_ROLES.includes(role)) return NextResponse.json({ error: 'You can’t change dashboard stages' }, { status: 403 });

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  // A deal put on the board as its own card (board_deal_placements, 197): its own stage, not the number's.
  if (typeof body?.placementId === 'string') return movePlacement(admin, user.id, anyProject, body.placementId, body?.stage);
  const projectNo = typeof body?.projectNo === 'string' ? body.projectNo.trim().replace(/^#/, '').toUpperCase() : '';
  // "507", or a T-series hotel job ("T1"; migration 171).
  if (!PROJECT_NO_RE.test(projectNo) || projectNo.length > 8) return NextResponse.json({ error: 'This card has no project number' }, { status: 400 });
  const raw = body?.stage;
  const stage = raw === null || raw === 'auto' || raw === '' ? null : raw;
  if (stage !== null && !isBoardStage(stage)) return NextResponse.json({ error: 'Pick a stage' }, { status: 400 });
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) || null : null;

  // A PM changes only their own projects: our project's T-Lines PM, or the T-Lines PM set on a card of it.
  if (!anyProject) {
    const [{ data: projects }, { data: cards }] = await Promise.all([
      admin.from('projects').select('code, tlines_pm_id').eq('tlines_pm_id', user.id).is('deleted_at', null).limit(1000),
      admin.from('board_assignees').select('label').eq('user_id', user.id).like('stage', '%:tlines_pm').limit(2000),
    ]);
    const digits = (s: string | null) => (s ?? '').match(/\d+/)?.[0] ?? null;
    const mine = [...(projects ?? []).map((p: { code: string }) => digits(p.code)), ...(cards ?? []).map((c: { label: string | null }) => digits(c.label))];
    if (!mine.includes(projectNo)) return NextResponse.json({ error: 'Only this project’s T-Lines PM (or a dashboard manager) can move it' }, { status: 403 });
  }

  const { data: before } = await admin.from('board_stage_overrides').select('stage, note').eq('project_no', projectNo).maybeSingle();
  const { error } = stage === null
    ? await admin.from('board_stage_overrides').delete().eq('project_no', projectNo)
    : await admin.from('board_stage_overrides').upsert(
      { project_no: projectNo, stage, note, set_by: user.id, set_at: new Date().toISOString() }, { onConflict: 'project_no' });
  if (error) {
    const missing = error.code === '42P01' || /board_stage_overrides/.test(error.message ?? '');
    return NextResponse.json(
      { error: missing ? 'Run migration 166_board_stage_overrides.sql in Supabase first. Already ran it? Run NOTIFY pgrst, \'reload schema\'; and try again.' : 'Could not save the stage' },
      { status: missing ? 503 : 500 },
    );
  }
  await logAudit({
    actorId: user.id, action: 'board.stage_set', resource: `project_no:${projectNo}`,
    oldValue: before ?? null, newValue: stage ? { stage, label: BOARD_STAGE_LABEL[stage], note } : { stage: 'auto' },
  });
  // Moved out of Clients Opportunity into the first Trust step: hand it to Trust Lines (open it in
  // the Trust System with its deal's details, unless it is there already).
  const fromBefore = (body?.from as string | undefined) ?? before?.stage ?? null;
  let handover: HandoverResult | null = null;
  if (opensInTrust(stage, fromBefore)) {
    // Only when the person confirmed it on the board (a project opened there isn't removed by
    // moving the card back) — an unconfirmed move just moves the card.
    handover = body?.openInTrust === true
      ? await handOverToTrust(admin, projectNo, user.id, pageAllowed(role, await getRolePermissions(admin, role), PROJECT_TO_TRUST_KEY))
      : { opened: false, skipped: 'not confirmed on the board' };
    if (handover.opened) await logAudit({ actorId: user.id, action: 'project.opened_in_trust', resource: `project_no:${projectNo}`, newValue: { via: 'dashboard' } });
  }
  // A card moved: check the data again once the answer is out (lib/dataAlerts).
  after(() => runDataAlertsLogged(admin, 'board_stage'));
  return NextResponse.json({ ok: true, stage, handover });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function movePlacement(admin: any, userId: string, anyProject: boolean, id: string, stage: unknown) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Pick a card' }, { status: 400 });
  if (!isBoardStage(stage)) return NextResponse.json({ error: 'Pick a stage' }, { status: 400 });
  const { data: before, error: readErr } = await admin.from('board_deal_placements').select('id, deal_kind, deal_id, code, stage').eq('id', id).eq('decision', 'placed').maybeSingle();
  if (readErr) return NextResponse.json({ error: 'Run migration 197_board_deal_placements.sql in Supabase first.' }, { status: 503 });
  if (!before) return NextResponse.json({ error: 'This card is not on the board any more' }, { status: 404 });
  // A PM moves only cards they are the T-Lines PM of.
  if (!anyProject) {
    const { data: mine } = await admin.from('board_assignees').select('stage').eq('user_id', userId).eq('item_id', before.deal_id).like('stage', '%:tlines_pm').limit(1);
    if (!(mine ?? []).length) return NextResponse.json({ error: 'Only this job’s T-Lines PM (or a dashboard manager) can move it' }, { status: 403 });
  }
  const { error } = await admin.from('board_deal_placements').update({ stage, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) return NextResponse.json({ error: 'Could not save the stage' }, { status: 500 });
  await logAudit({
    actorId: userId, action: 'board.stage_set', resource: `${before.deal_kind}:${before.deal_id}`,
    oldValue: { code: before.code, stage: before.stage }, newValue: { code: before.code, stage, label: BOARD_STAGE_LABEL[stage] },
  });
  after(() => runDataAlertsLogged(admin, 'board_stage'));
  return NextResponse.json({ ok: true, stage, handover: null });
}
