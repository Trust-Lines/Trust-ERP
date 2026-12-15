import { NextResponse, after } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { logAudit } from '@/lib/audit/log';
import { PROJECT_NO_RE, projectNumber } from '@/lib/keyClients/match';
import { BOARD_STAGE_LABEL, isBoardStage } from '@/lib/board/stageOverride';
import { runDataAlertsLogged } from '@/lib/dataAlerts/trigger';

// Won deals — no project (migration 172): decide what a won deal's project number is.
// Body: { projectNo, action: 'place' | 'not_project' | 'undo', stage?, note? }
//   place        put it on the board in `stage` (board_stage_overrides, 166) and remember why
//   not_project  keep it off the board
//   undo         forget the decision (and take it off the board if this page put it there)
// Roles page → "Decide on won deals" (edit.won_deals); GM and ops manager until set separately.
export async function POST(req: Request) {
  const g = await requireApiPage('edit.won_deals');
  if (g.deny) return g.deny;
  const { user, admin } = g;

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const projectNo = typeof body?.projectNo === 'string' ? body.projectNo.trim().replace(/^#/, '').toUpperCase() : '';
  const action = body?.action;
  const stage = body?.stage;
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) || null : null;
  if (!PROJECT_NO_RE.test(projectNo) || projectNo.length > 8) return NextResponse.json({ error: 'Pick a project number' }, { status: 400 });
  if (action !== 'place' && action !== 'not_project' && action !== 'undo') return NextResponse.json({ error: 'Pick what to do with it' }, { status: 400 });
  if (action === 'place' && !isBoardStage(stage)) return NextResponse.json({ error: 'Pick the board stage to put it in' }, { status: 400 });

  const { data: before, error: readErr } = await admin.from('won_deal_decisions').select('decision, stage, note').eq('project_no', projectNo).maybeSingle();
  if (readErr) {
    const missing = /won_deal_decisions/.test(readErr.message ?? '');
    return NextResponse.json({ error: missing ? 'Run migration 172_won_deal_decisions.sql in Supabase first.' : 'Could not save' }, { status: missing ? 503 : 500 });
  }

  if (action === 'undo') {
    if (!before) return NextResponse.json({ ok: true });
    // Off the board too, when the stage there is still the one this page set.
    if (before.decision === 'placed' && before.stage) {
      await admin.from('board_stage_overrides').delete().eq('project_no', projectNo).eq('stage', before.stage);
    }
    const { error } = await admin.from('won_deal_decisions').delete().eq('project_no', projectNo);
    if (error) return NextResponse.json({ error: 'Could not undo' }, { status: 500 });
  } else {
    // Only a number a won deal carries.
    const { data: deals } = await admin.from('opportunities').select('external_project_code')
      .eq('stage', 'closed_won').is('deleted_at', null).ilike('external_project_code', projectNo.startsWith('T') ? 'T%' : `%${projectNo}%`).limit(500);
    if (!((deals ?? []) as { external_project_code: string | null }[]).some(d => projectNumber(d.external_project_code) === projectNo)) {
      return NextResponse.json({ error: `No won deal carries #${projectNo}` }, { status: 400 });
    }
    const now = new Date().toISOString();
    if (action === 'place') {
      const { error } = await admin.from('board_stage_overrides').upsert(
        { project_no: projectNo, stage, note, set_by: user.id, set_at: now }, { onConflict: 'project_no' });
      if (error) {
        const old = /check/i.test(error.message ?? '') && projectNo.startsWith('T');
        return NextResponse.json({ error: old ? 'Run migration 171_board_stage_t_series.sql in Supabase first (T-series numbers).' : 'Could not put it on the board' }, { status: 500 });
      }
    } else if (before?.decision === 'placed' && before.stage) {
      await admin.from('board_stage_overrides').delete().eq('project_no', projectNo).eq('stage', before.stage);
    }
    const { error } = await admin.from('won_deal_decisions').upsert({
      project_no: projectNo, decision: action === 'place' ? 'placed' : 'not_project', stage: action === 'place' ? stage : null,
      note, decided_by: user.id, decided_at: now,
    }, { onConflict: 'project_no' });
    if (error) return NextResponse.json({ error: 'Could not save' }, { status: 500 });
  }

  await logAudit({
    actorId: user.id, action: `won_deal.${action}`, resource: `project_no:${projectNo}`,
    oldValue: before ?? null,
    newValue: action === 'undo' ? null : { decision: action, stage: action === 'place' ? BOARD_STAGE_LABEL[stage as keyof typeof BOARD_STAGE_LABEL] : null, note },
  });
  after(() => runDataAlertsLogged(admin, 'won_deals'));
  return NextResponse.json({ ok: true });
}
