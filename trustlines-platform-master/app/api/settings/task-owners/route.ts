import { NextResponse } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { logAudit } from '@/lib/audit/log';
import { loadTrustProjects } from '@/lib/trust/board';
import {
  TASK_OWNERS_KEY, TASK_OWNERS_NOT_READY, TYPE_KEY_PREFIX, isTaskOwnerKey, isUuid, normType, taskOwnersNotReady,
  type TaskOwnerRow,
} from '@/lib/tasks/owners';

// Settings → Task owners (task_owners, migration 185). Who may: the "Choose task owners" switch
// (Roles page; GM only until set).
// GET → { rows, types, groups, people }   types: every type in the Trust System + any saved one
// PUT { key, roles, userIds } → saves one duty's owners (empty lists clear it).

type Person = { id: string; full_name: string | null; role: string | null };

export async function GET() {
  const { admin, deny } = await requireApiPage(TASK_OWNERS_KEY);
  if (deny) return deny;

  const [ownersRes, peopleRes, trust] = await Promise.all([
    admin.from('task_owners').select('key, roles, user_ids, updated_at'),
    admin.from('profiles').select('id, full_name, role').eq('is_active', true).not('full_name', 'is', null).order('full_name'),
    loadTrustProjects({ includeDone: true }),
  ]);
  if (ownersRes.error) {
    return taskOwnersNotReady(ownersRes.error)
      ? NextResponse.json(TASK_OWNERS_NOT_READY, { status: 503 })
      : NextResponse.json({ error: ownersRes.error.message }, { status: 500 });
  }
  const rows: TaskOwnerRow[] = ((ownersRes.data ?? []) as { key: string; roles: string[] | null; user_ids: string[] | null; updated_at: string | null }[])
    .map(r => ({ key: r.key, roles: r.roles ?? [], userIds: r.user_ids ?? [], updatedAt: r.updated_at }));

  // Types: what the Trust System uses, how often (open rows first), plus any type saved before.
  const count = new Map<string, number>();
  for (const p of trust.projects) for (const i of p.items ?? []) {
    const t = normType(i.type);
    if (t) count.set(t, (count.get(t) ?? 0) + 1);
  }
  for (const r of rows) if (r.key.startsWith(TYPE_KEY_PREFIX)) {
    const t = r.key.slice(TYPE_KEY_PREFIX.length);
    if (!count.has(t)) count.set(t, 0);
  }
  const types = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([type, rowsCount]) => ({ type, rows: rowsCount }));

  const people = ((peopleRes.data ?? []) as Person[]).map(p => ({ id: p.id, name: p.full_name ?? '', role: p.role ?? '' }));
  const byRole = new Map<string, string[]>();
  for (const p of people) if (p.role) byRole.set(p.role, [...(byRole.get(p.role) ?? []), p.name]);
  const groups = [...byRole.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([role, members]) => ({ role, members }));

  return NextResponse.json({ rows, types, groups, people, trustError: trust.error });
}

export async function PUT(req: Request) {
  const { user, admin, deny } = await requireApiPage(TASK_OWNERS_KEY);
  if (deny) return deny;

  const body = await req.json().catch(() => null) as { key?: unknown; roles?: unknown; userIds?: unknown } | null;
  const key = typeof body?.key === 'string' && body.key.startsWith(TYPE_KEY_PREFIX)
    ? `${TYPE_KEY_PREFIX}${normType(body.key.slice(TYPE_KEY_PREFIX.length))}` : body?.key;
  if (!isTaskOwnerKey(key)) return NextResponse.json({ error: 'Unknown duty' }, { status: 400 });
  const roles = Array.isArray(body?.roles) ? [...new Set(body.roles.filter((r): r is string => typeof r === 'string' && /^[a-z0-9_]{1,60}$/.test(r)))] : null;
  const userIds = Array.isArray(body?.userIds) ? [...new Set(body.userIds.filter(isUuid))] : null;
  if (!roles || !userIds) return NextResponse.json({ error: 'Send roles and userIds as lists' }, { status: 400 });
  if (roles.length > 30 || userIds.length > 100) return NextResponse.json({ error: 'Too many picks' }, { status: 400 });

  // Only active people, and groups someone active is in.
  if (userIds.length || roles.length) {
    const { data: found } = await admin.from('profiles').select('id, role').eq('is_active', true) as { data: { id: string; role: string | null }[] | null };
    const active = new Set((found ?? []).map(p => p.id));
    const liveRoles = new Set((found ?? []).map(p => p.role).filter(Boolean));
    const badUser = userIds.find(id => !active.has(id));
    if (badUser) return NextResponse.json({ error: 'One of the people is not an active member' }, { status: 400 });
    const badRole = roles.find(r => !liveRoles.has(r));
    if (badRole) return NextResponse.json({ error: `No active member has the role ${badRole}` }, { status: 400 });
  }

  const { data: before } = await admin.from('task_owners').select('roles, user_ids').eq('key', key).maybeSingle();
  const { error } = await admin.from('task_owners').upsert(
    { key, roles, user_ids: userIds, updated_by: user.id, updated_at: new Date().toISOString() },
    { onConflict: 'key' },
  );
  if (error) {
    return taskOwnersNotReady(error)
      ? NextResponse.json(TASK_OWNERS_NOT_READY, { status: 503 })
      : NextResponse.json({ error: error.message }, { status: 500 });
  }
  await logAudit({
    actorId: user.id, action: 'task_owners.updated', resource: `task_owners:${key}`,
    oldValue: before ?? null, newValue: { roles, user_ids: userIds },
  });
  return NextResponse.json({ ok: true, row: { key, roles, userIds } });
}
