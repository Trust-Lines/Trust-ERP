import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/permissions/requireApi';
import { logAudit } from '@/lib/audit/log';
import { MARKETING_ROLES } from '@/lib/marketing/roles';
import { SALES_HANDOFF_ROLES } from '@/lib/sales/roles';
import { assertOpportunityAccess } from '@/lib/marketing/opportunityAccess';
import { assertPotentialAccess } from '@/lib/marketing/potentialAccess';
import { resolveConflict, type Conflict, type DealKind } from '@/lib/clickup/liveSync';

// A deal's "ClickUp says something else" notes (clickup_conflicts, migration 167).
//   GET  ?kind=opportunity|potential&id=…   the open ones, with our current value next to ClickUp's
//   POST { kind, id, column, action: 'take' | 'keep' }   take ClickUp's value, or keep ours
// Same people and access rules as the deal itself.
const ALLOWED_ROLES = [...SALES_HANDOFF_ROLES, ...MARKETING_ROLES];
const TABLE: Record<DealKind, string> = { opportunity: 'opportunities', potential: 'prospect_potentials' };
const COLUMN = /^[a-z_]{2,40}$/;

async function load(req: { kind: unknown; id: unknown }, mode: 'read' | 'write') {
  const { user, role, admin, deny } = await requireRole(ALLOWED_ROLES);
  if (deny) return { deny };
  const kind: DealKind | null = req.kind === 'potential' ? 'potential' : req.kind === 'opportunity' ? 'opportunity' : null;
  const id = typeof req.id === 'string' && /^[0-9a-f-]{36}$/i.test(req.id) ? req.id : null;
  if (!kind || !id) return { deny: NextResponse.json({ error: 'Not found' }, { status: 404 }) };
  const denied = kind === 'opportunity'
    ? await assertOpportunityAccess(admin, id, user.id, role, mode)
    : await assertPotentialAccess(admin, id, user.id, role, mode);
  if (denied) return { deny: denied };
  const { data, error } = await admin.from(TABLE[kind]).select('clickup_conflicts').eq('id', id).maybeSingle();
  if (error) return { deny: NextResponse.json({ conflicts: [] }) };   // before migration 167
  return { user, admin, kind, id, conflicts: (data?.clickup_conflicts ?? null) as Record<string, Conflict> | null };
}

export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams;
  const r = await load({ kind: q.get('kind'), id: q.get('id') }, 'read');
  if ('deny' in r && r.deny) return r.deny;
  const { admin, kind, id, conflicts } = r as Exclude<typeof r, { deny: unknown }>;
  const cols = Object.keys(conflicts ?? {}).filter(c => COLUMN.test(c) && c !== 'kind');
  let current: Record<string, unknown> = {};
  if (cols.length) {
    const { data } = await admin.from(TABLE[kind]).select(cols.join(', ')).eq('id', id).maybeSingle();
    current = (data ?? {}) as Record<string, unknown>;
  }
  return NextResponse.json({
    conflicts: Object.entries(conflicts ?? {}).map(([column, c]) => ({ column, clickup: c.clickup, ours: current[column] ?? null, at: c.at, note: c.note ?? null })),
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null) as { kind?: unknown; id?: unknown; column?: unknown; action?: unknown } | null;
  const r = await load({ kind: body?.kind, id: body?.id }, 'write');
  if ('deny' in r && r.deny) return r.deny;
  const { user, admin, kind, id, conflicts } = r as Exclude<typeof r, { deny: unknown }>;
  const column = typeof body?.column === 'string' && COLUMN.test(body.column) ? body.column : null;
  const action = body?.action === 'take' ? 'take' : body?.action === 'keep' ? 'keep' : null;
  if (!column || !action) return NextResponse.json({ error: 'Pick what to do' }, { status: 400 });
  const out = resolveConflict(kind, conflicts, column, action);
  if (out.error) return NextResponse.json({ error: out.error }, { status: 400 });
  const { error } = await admin.from(TABLE[kind]).update({ ...out.patch, clickup_conflicts: out.conflicts, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) return NextResponse.json({ error: 'Could not save' }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'clickup.conflict_resolved', resource: `${kind}:${id}`, newValue: { column, action, value: out.patch[column] ?? null } });
  return NextResponse.json({ ok: true });
}
