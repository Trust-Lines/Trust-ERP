import { NextResponse } from 'next/server';
import { requireTlinesDashboard } from '@/lib/keyClients/access';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { logAudit } from '@/lib/audit/log';
import { archiveKey } from '@/lib/board/archive';
import { BOARD_TIMELINE_KEY, cleanDays } from '@/lib/board/timeline';
import { timelinesNotReady } from '@/lib/board/timelineServer';
import { seesAllProjects } from '@/lib/permissions/ownProjects';

// Dashboard → card → Deadlines (board_timelines, migration 176).
// PUT { card: { kind, id, projectNo }, priority, days } — Priority on/off and the step times the
// PM set ({"technical": 21}; a step left out keeps the standard / shared-out time). Priority off
// with no own times removes the row: the project is back on the default plan.
// Who: the "Set project deadlines" switch (Roles page; GM until set) or a Coordinator (Team).

export async function PUT(req: Request) {
  const { user, role, admin, deny } = await requireTlinesDashboard('page.dashboard');
  if (deny) return deny;
  const perms = await getRolePermissions(admin, role);
  if (!pageAllowed(role, perms, BOARD_TIMELINE_KEY) && !(await seesAllProjects(user.id))) return NextResponse.json({ error: 'You can’t change project deadlines' }, { status: 403 });

  const body = await req.json().catch(() => null) as { card?: Record<string, unknown>; priority?: unknown; days?: unknown } | null;
  const card = body?.card;
  if (!card || typeof card.kind !== 'string' || typeof card.id !== 'string' || !/^[a-z_]{1,30}$/.test(card.kind) || card.id.length > 80) {
    return NextResponse.json({ error: 'Which card?' }, { status: 400 });
  }
  const key = archiveKey({ kind: card.kind, id: card.id, projectNo: typeof card.projectNo === 'string' ? card.projectNo : null });
  const priority = body?.priority === true;
  const days = cleanDays(body?.days);

  const { data: before } = await admin.from('board_timelines').select('priority, days').eq('item_key', key).maybeSingle();
  const res = !priority && Object.keys(days).length === 0
    ? await admin.from('board_timelines').delete().eq('item_key', key)
    : await admin.from('board_timelines').upsert({ item_key: key, priority, days, updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: 'item_key' });
  if (res.error) {
    if (timelinesNotReady(res.error)) return NextResponse.json({ error: 'Deadlines aren’t set up yet (migration 176)', notReady: true }, { status: 503 });
    console.error('[board timelines]', res.error.message);
    return NextResponse.json({ error: 'Could not save the deadlines' }, { status: 500 });
  }
  await logAudit({ actorId: user.id, action: 'board.timeline_set', resource: key, oldValue: before ?? null, newValue: { priority, days } });
  return NextResponse.json({ ok: true, setting: { priority, days } });
}
