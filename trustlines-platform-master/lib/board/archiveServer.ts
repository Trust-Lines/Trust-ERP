import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { requireTlinesDashboard } from '@/lib/keyClients/access';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { BOARD_ARCHIVE_KEY } from '@/lib/board/archive';

/** The archive API's gate: the dashboard, plus the "Archive dashboard cards" switch (Roles page). */
export async function archiveAccess(): Promise<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { user: User; admin: any; deny: null }
  | { user: null; admin: null; deny: NextResponse }
> {
  const ctx = await requireTlinesDashboard('page.dashboard');
  if (ctx.deny) return { user: null, admin: null, deny: ctx.deny };
  const perms = await getRolePermissions(ctx.admin, ctx.role);
  if (!pageAllowed(ctx.role, perms, BOARD_ARCHIVE_KEY)) {
    return { user: null, admin: null, deny: NextResponse.json({ error: 'Only the people allowed to archive (Roles page) can do this' }, { status: 403 }) };
  }
  return { user: ctx.user, admin: ctx.admin, deny: null };
}

export const ARCHIVE_NOT_READY = { error: 'The archive isn’t set up yet (migration 175)', notReady: true };
