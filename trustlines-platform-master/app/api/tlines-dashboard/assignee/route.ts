import { NextResponse } from 'next/server';
import { requireTlinesDashboard } from '@/lib/keyClients/access';
import { BOARD_STAGES } from '@/lib/board/stageOverride';
import { canAssignBoard } from '@/lib/board/assignAccess';

const KINDS = ['trust', 'opportunity', 'potential'];
// installation / completed: the installation plan's cards (item_id = installations.id).
// Every board stage, Ready For Installation included (it was missing, so its cards could not be assigned).
// Partial Shipped (181) is a section of its own, not a stage a PM moves a project to.
const STAGES: readonly string[] = [...BOARD_STAGES, 'partial_shipped'];

// Every card has two people per stage: its Trust PM and its T-Lines PM.
const ROLES = ['trust_pm', 'tlines_pm'];

// TLines dashboard → a card's Trust PM / T-Lines PM, for the stage it is in.
// Body: { itemKind, itemId, stage, role, label, userId } — userId null clears it. Stored on our
// side (board_assignees, migration 137); the Trust System itself is never written. The Trust PM
// is stored under the plain stage (so every assignment made before there were two stays the
// Trust PM), the T-Lines PM under "<stage>:tlines_pm" — no schema change needed.
export async function PUT(req: Request) {
  const { user, admin, deny } = await requireTlinesDashboard('page.dashboard');
  if (deny) return deny;
  // Roles page → "Assign dashboard cards", or a Coordinator (Team).
  if (!(await canAssignBoard(admin, user.id))) {
    return NextResponse.json({ error: 'You can’t assign dashboard cards — ask the General Manager to turn on “Assign dashboard cards” for your role.' }, { status: 403 });
  }

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const itemKind = str(body?.itemKind), itemId = str(body?.itemId), stage = str(body?.stage);
  const label = str(body?.label).slice(0, 120) || null;
  const userId = str(body?.userId) || null;
  const role = str(body?.role) || 'trust_pm';
  // Say what is wrong with the card in plain words instead of one generic error.
  if (!itemId || itemId.length > 64) {
    return NextResponse.json({ error: 'This card has no record behind it — no system (Trust System, Sales or the installation plan) has sent its data yet, so it can’t be assigned.' }, { status: 400 });
  }
  if (!KINDS.includes(itemKind)) {
    return NextResponse.json({ error: 'This card comes from our own project list, which takes its PM on the project page, not here.' }, { status: 400 });
  }
  if (!STAGES.includes(stage)) {
    return NextResponse.json({ error: `This card is in a stage the board doesn’t know (“${stage || 'none'}”) — reload the page.` }, { status: 400 });
  }
  if (!ROLES.includes(role)) {
    return NextResponse.json({ error: 'Pick Trust PM or T-Lines PM.' }, { status: 400 });
  }
  const key = { item_kind: itemKind, item_id: itemId, stage: role === 'tlines_pm' ? `${stage}:tlines_pm` : stage };

  if (!userId) {
    const { error } = await admin.from('board_assignees').delete().match(key);
    if (error) return failed(error);
    return NextResponse.json({ ok: true, userId: null });
  }

  const { data: person } = await admin.from('profiles').select('id').eq('id', userId).eq('is_active', true).maybeSingle();
  if (!person) return NextResponse.json({ error: 'Unknown user' }, { status: 400 });
  const { error } = await admin.from('board_assignees').upsert({
    ...key, label, user_id: userId, assigned_by: user.id, updated_at: new Date().toISOString(),
  }, { onConflict: 'item_kind,item_id,stage' });
  if (error) return failed(error);
  return NextResponse.json({ ok: true, userId });
}

function failed(error: { code?: string; message: string }) {
  if (error.code === '42P01' || /board_assignees/.test(error.message)) {
    return NextResponse.json({ error: 'Assigning isn’t set up yet (migration 137)' }, { status: 503 });
  }
  console.error('[tlines-dashboard/assignee]', error.message);
  return NextResponse.json({ error: 'Could not save the assignment' }, { status: 500 });
}
