import { NextRequest, NextResponse } from 'next/server';
import { getRealUser } from '@/lib/supabase/server';
import { createRawAdminClient } from '@/lib/supabase/admin';
import {
  realRoleOf, viewAsTarget, VIEW_AS_ALLOWED, VIEW_AS_COOKIE, VIEW_AS_RO_COOKIE, VIEW_AS_ROLES, VIEW_AS_USER_COOKIE,
} from '@/lib/viewAs';
import { logAudit } from '@/lib/audit/log';

// "View as role" / "View as person" for a General Manager. Always checks the REAL signed-in user
// and role (lib/viewAs.ts) — never the one being viewed as, so the way back always works.

async function realGm() {
  const user = await getRealUser();
  if (!user) return { user: null, deny: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  const realRole = await realRoleOf(user.id);
  if (!realRole || !VIEW_AS_ALLOWED.includes(realRole)) {
    return { user: null, deny: NextResponse.json({ error: 'Only a General Manager can view as someone else' }, { status: 403 }) };
  }
  return { user, realRole, deny: null };
}

/** The people a GM can view as: active, not a General Manager. */
export async function GET() {
  const { user, deny } = await realGm();
  if (deny) return deny;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (createRawAdminClient() as any).from('profiles')
    .select('id, full_name, role').eq('is_active', true).neq('id', user.id).order('full_name').limit(500);
  const people = ((data ?? []) as { id: string; full_name: string | null; role: string | null }[])
    .filter(p => p.role && !VIEW_AS_ALLOWED.includes(p.role))
    .map(p => ({ id: p.id, name: p.full_name ?? '—', role: p.role }));
  return NextResponse.json({ people });
}

const COOKIE = { path: '/', sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 8 };
const clear = (res: NextResponse, name: string) => res.cookies.set(name, '', { path: '/', maxAge: 0 });

/** Body: { role } to view as a role, { userId } to view as a person, {} / nulls to stop. */
export async function POST(req: NextRequest) {
  const { user, realRole, deny } = await realGm();
  if (deny) return deny;

  const body = await req.json().catch(() => ({})) as { role?: string | null; userId?: string | null };
  const role = body.role ?? null;
  const userId = body.userId ?? null;

  if (userId) {
    const target = await viewAsTarget(userId);
    if (!target || target.id === user.id) return NextResponse.json({ error: 'You can’t view as this person' }, { status: 400 });
    const res = NextResponse.json({ ok: true, userId: target.id });
    clear(res, VIEW_AS_COOKIE);
    res.cookies.set(VIEW_AS_USER_COOKIE, target.id, { ...COOKIE, httpOnly: true });
    res.cookies.set(VIEW_AS_RO_COOKIE, '1', { ...COOKIE, httpOnly: false });
    await logAudit({ actorId: user.id, action: 'view_as.person_started', resource: `profile:${target.id}`, newValue: { userId: target.id, role: target.role, name: target.fullName } });
    return res;
  }

  const res = NextResponse.json({ ok: true, role });
  clear(res, VIEW_AS_USER_COOKIE);
  clear(res, VIEW_AS_RO_COOKIE);
  if (!role || role === realRole) {
    clear(res, VIEW_AS_COOKIE);
  } else {
    if (!VIEW_AS_ROLES.includes(role)) return NextResponse.json({ error: 'Unknown role' }, { status: 400 });
    res.cookies.set(VIEW_AS_COOKIE, role, { ...COOKIE, httpOnly: true });
  }
  await logAudit({ actorId: user.id, action: role ? 'view_as.started' : 'view_as.stopped', resource: `profile:${user.id}`, newValue: { role } });
  return res;
}
