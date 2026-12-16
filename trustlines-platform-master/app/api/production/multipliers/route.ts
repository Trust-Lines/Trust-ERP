import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRolePermissions } from '@/lib/permissions/server';
import { productionAccess } from '@/lib/production/access';
import { logAudit } from '@/lib/audit/log';
import { MULTIPLIER_TOTAL_KEY } from '@/lib/production/multiplier';

export const dynamic = 'force-dynamic';

// Production Board → MULTIPLIER (migration 174): a manual value per project and type, plus a manual
// project total. Sensitive, like the Trust System's: its own table, never in the board's rows, and
// only for Roles page → "MULTIPLIER column" (never tlines_pm). Editing also needs "Edit rows".

async function access() {
  const { user, unauth } = await requireUser();
  if (!user) return { deny: unauth } as const;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (data as { role?: string } | null)?.role ?? null;
  const acc = productionAccess(role, await getRolePermissions(admin, role));
  if (!acc.viewMultiplier) return { deny: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) } as const;
  return { user, admin, acc } as const;
}

const missingTable = (e: { message: string; code?: string }) => e.code === 'PGRST205' || e.code === '42P01' || /does not exist|schema cache/i.test(e.message);

export async function GET() {
  const a = await access();
  if ('deny' in a) return a.deny;
  const { data, error } = await a.admin.from('production_project_margins').select('project_id, type_key, value').not('value', 'is', null).limit(10000);
  if (error) return missingTable(error) ? NextResponse.json({ rows: [], notReady: true }) : NextResponse.json({ error: 'Could not load the multipliers' }, { status: 500 });
  return NextResponse.json({ rows: data ?? [] }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

// { projectId, typeKey: 'type:<Type>' | '__TOTAL__', value: number | null }
export async function PUT(req: NextRequest) {
  const a = await access();
  if ('deny' in a) return a.deny;
  if (!a.acc.editRows) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { projectId?: unknown; typeKey?: unknown; value?: unknown };
  const projectId = typeof b.projectId === 'string' ? b.projectId : '';
  const typeKey = typeof b.typeKey === 'string' ? b.typeKey.trim().slice(0, 200) : '';
  if (!projectId || !(typeKey === MULTIPLIER_TOTAL_KEY || /^type:.+/.test(typeKey))) return NextResponse.json({ error: 'Pick a project and type' }, { status: 400 });
  const value = b.value === null || b.value === '' || b.value === undefined ? null : Number(b.value);
  if (value !== null && (!Number.isFinite(value) || value < 0 || value > 9_999_999)) return NextResponse.json({ error: 'The multiplier must be a positive number' }, { status: 400 });

  const { data: project } = await a.admin.from('projects').select('id').eq('id', projectId).is('deleted_at', null).maybeSingle();
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  const { data: before } = await a.admin.from('production_project_margins').select('value').eq('project_id', projectId).eq('type_key', typeKey).maybeSingle();
  const { error } = await a.admin.from('production_project_margins').upsert({
    project_id: projectId, type_key: typeKey, value: value === null ? null : Math.round(value * 100) / 100,
    updated_by: a.user.id, updated_at: new Date().toISOString(),
  }, { onConflict: 'project_id,type_key' });
  if (error) return NextResponse.json({ error: missingTable(error) ? 'The MULTIPLIER column needs migration 174' : 'Could not save' }, { status: missingTable(error) ? 503 : 500 });
  await logAudit({ actorId: a.user.id, action: 'production.multiplier_set', projectId, resource: `project:${projectId}`, oldValue: before ?? null, newValue: { typeKey, value } });
  return NextResponse.json({ ok: true });
}
