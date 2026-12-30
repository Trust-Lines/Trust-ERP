import { NextResponse } from 'next/server';
import { requireTlinesDashboard } from '@/lib/keyClients/access';
import { getRolePermissions } from '@/lib/permissions/server';
import { seesAllProjects } from '@/lib/permissions/ownProjects';
import { boardRightAllowed } from '@/lib/board/assignAccess';
import { logAudit } from '@/lib/audit/log';
import { archiveKey } from '@/lib/board/archive';
import { BOARD_YEAR_KEY, isHalf, isYear } from '@/lib/board/cardYear';

// Dashboard → card → Year (board_card_years, migration 198): which year's project a card is, for a
// card the Trust System doesn't know (a Trust card takes its year and half from there, read-only).
// PUT { card: { kind, id, projectNo }, year: 2026 | null, half: 'FIRST_HALF' | 'SECOND_HALF' | null }
// — year null clears it. Who: Roles page → "Set the year of dashboard cards" (GM and ops manager
// until set separately), or a Coordinator (Team).

export async function PUT(req: Request) {
  const { user, role, admin, deny } = await requireTlinesDashboard('page.dashboard');
  if (deny) return deny;
  const perms = await getRolePermissions(admin, role);
  if (!boardRightAllowed(BOARD_YEAR_KEY, role, perms, await seesAllProjects(user.id))) return NextResponse.json({ error: 'You can’t set the year of cards' }, { status: 403 });

  const body = await req.json().catch(() => null) as { card?: Record<string, unknown>; year?: unknown; half?: unknown } | null;
  const card = body?.card;
  if (!card || typeof card.kind !== 'string' || typeof card.id !== 'string' || !/^[a-z_]{1,30}$/.test(card.kind) || card.id.length > 80) {
    return NextResponse.json({ error: 'Which card?' }, { status: 400 });
  }
  const year = body?.year ?? null;
  if (year !== null && !isYear(year)) return NextResponse.json({ error: 'Pick a year' }, { status: 400 });
  const half = isHalf(body?.half) ? body!.half : null;
  const key = archiveKey({ kind: card.kind, id: card.id, projectNo: typeof card.projectNo === 'string' ? card.projectNo : null });

  const { data: before, error: readErr } = await admin.from('board_card_years').select('year, half').eq('item_key', key).maybeSingle();
  if (readErr) return NextResponse.json({ error: 'Run migration 198_board_card_years.sql in Supabase first.' }, { status: 503 });
  const res = year === null
    ? await admin.from('board_card_years').delete().eq('item_key', key)
    : await admin.from('board_card_years').upsert({ item_key: key, year, half, updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: 'item_key' });
  if (res.error) return NextResponse.json({ error: 'Could not save the year' }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'board.year_set', resource: key, oldValue: before ?? null, newValue: year === null ? null : { year, half } });
  return NextResponse.json({ ok: true });
}
