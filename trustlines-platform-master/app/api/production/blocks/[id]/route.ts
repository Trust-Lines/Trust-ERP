import { NextRequest, NextResponse } from 'next/server';
import { requireProductionWrite } from '@/lib/production/guard';
import { PROD_KEYS } from '@/lib/production/access';
import { logAudit } from '@/lib/audit/log';
import { pushBlock, pushItemCreate, pushItemDelete, trustFailure } from '@/lib/trust/writeBack';
import { pfOwnerForProject } from '@/lib/production/pfCode';
import { codeWithNumber, nameWithCode, rewritePfCode } from '@/lib/production/renumber';
import { ProjectNumberError, usedProjectNumbers } from '@/lib/projects/number';
import { knownCustomTypes, resolveTypes } from '@/lib/production/customTypes';

export const dynamic = 'force-dynamic';

// The Production tracker's project menu (right click on a Project # box or a project header),
// Trust System "ProjectMenu" behaviour on T-ERP's own data:
//   PATCH  ?kind=project|direct_order|missing_extra
//          { isUrgent } | { name } | { address } | { bucket } | { types: { add: [{ type, customTypeCode? }], remove: [type] } }
//          | { projectNo } (projects only, its own Roles switch: renumbers the project + its PF codes)
//   DELETE ?kind=…   → the project / case goes to the trash (deleted_at), never removed.
// A block is a T-ERP project (kind=project) or a production case (Direct Order / Missing & Extra).

type Params = { params: Promise<{ id: string }> };
const KINDS = ['project', 'direct_order', 'missing_extra'] as const;
type Kind = typeof KINDS[number];
const BUCKETS = new Set(['TLINES_NE', 'TLINES_SE', 'TLINES_NW', 'CVW', 'TLINES_HQ', 'TLINES_TC']);

const now = () => new Date().toISOString();
const clean = (v: unknown, max = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function kindOf(req: NextRequest): Kind | null {
  const k = req.nextUrl.searchParams.get('kind') ?? 'project';
  return (KINDS as readonly string[]).includes(k) ? (k as Kind) : null;
}

/** T-ERP project names read "STNE 440 - Cherry Hill, …": the part before " - " is the name, the rest the address. */
function splitName(full: string | null): { head: string; address: string } {
  const parts = String(full ?? '').split(' - ');
  return { head: parts[0].trim(), address: parts.slice(1).join(' - ').trim() };
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const renumber = 'projectNo' in body;
  const { user, admin, deny } = await requireProductionWrite(renumber ? PROD_KEYS.editProjectNo : PROD_KEYS.editProjects);
  if (deny) return deny;
  const { id } = await params;
  const kind = kindOf(req);
  if (!kind) return NextResponse.json({ error: 'Invalid kind' }, { status: 400 });
  if (renumber) {
    if (kind !== 'project') return NextResponse.json({ error: 'Only projects have a project number' }, { status: 400 });
    return changeProjectNo(admin, user.id, id, String(body.projectNo ?? '').trim());
  }

  const table = kind === 'project' ? 'projects' : 'production_cases';
  const { data: block } = await admin.from(table)
    .select(kind === 'project' ? 'id, code, name, region' : 'id, kind, code, name, address, bucket, base_project_name')
    .eq('id', id).is('deleted_at', null).maybeSingle() as {
      data: { id: string; code: string; name: string | null; region?: string | null; kind?: string; address?: string | null; bucket?: string | null; base_project_name?: string | null } | null;
    };
  if (!block || (kind !== 'project' && block.kind !== kind)) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  // ── Edit Types: removed types' rows go to the trash, each added type gets one empty row. ──
  if (body.types && typeof body.types === 'object') {
    const t = body.types as { add?: { type?: string; customTypeCode?: string | null }[]; remove?: string[] };
    const remove = [...new Set((t.remove ?? []).map(x => clean(x, 80)).filter(Boolean))];
    // Custom types: a known name keeps its code, a new one needs its own PF short code.
    const resolved = resolveTypes(t.add ?? [], t.add?.length ? await knownCustomTypes(admin) : []);
    if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });
    const add = resolved.types;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const scope = (q: any) => (kind === 'project' ? q.eq('project_id', id).eq('source', 'project') : q.eq('case_id', id));
    const { data: rows } = await scope(admin.from('production_items').select('id, type, sort_index').is('deleted_at', null)) as {
      data: { id: string; type: string; sort_index: number | null }[] | null;
    };
    const live = rows ?? [];
    const remaining = new Set(live.map(r => r.type).filter(x => !remove.includes(x)));
    for (const a of add) remaining.add(a.type);
    if (!remaining.size) return NextResponse.json({ error: 'Keep at least one type' }, { status: 400 });

    const trashIds = live.filter(r => remove.includes(r.type)).map(r => r.id);
    // Two-way Trust link: the removed types' Trust rows go to the Trust trash first.
    if (trashIds.length) {
      const { data: gone } = await admin.from('production_items').select('id, trust_id, project_id, case_id, source').in('id', trashIds);
      for (const r of gone ?? []) {
        const failed = trustFailure(await pushItemDelete(admin, r));
        if (failed) return NextResponse.json({ error: failed.error }, { status: failed.status });
      }
    }
    if (trashIds.length) {
      const { error } = await admin.from('production_items').update({ deleted_at: now(), updated_at: now() }).in('id', trashIds);
      if (error) return NextResponse.json({ error: 'Could not remove the types' }, { status: 500 });
    }
    let sort = live.reduce((m, r) => Math.max(m, (r.sort_index ?? 0) + 1), 0);
    const have = new Set(live.filter(r => !remove.includes(r.type)).map(r => r.type));
    const inserts = add.filter(a => !have.has(a.type)).map(a => ({
      project_id: kind === 'project' ? id : null, case_id: kind === 'project' ? null : id, source: kind,
      type: a.type, custom_type_code: a.code, sort_index: sort++, po_sign_status: 'NOT_SIGNED',
    }));
    // …and each added type gets its row in the Trust System too (its Trust id kept on ours).
    for (const row of inserts as Record<string, unknown>[]) {
      const pushed = await pushItemCreate(admin, { project_id: row.project_id as string | null, case_id: row.case_id as string | null, source: kind }, row.type as string, row.custom_type_code as string | null);
      const failed = trustFailure(pushed);
      if (failed) return NextResponse.json({ error: failed.error }, { status: failed.status });
      if ('ok' in pushed && pushed.ok && pushed.data?.id) Object.assign(row, { trust_id: pushed.data.id, trust_raw: pushed.data, trust_synced_at: now() });
    }
    if (inserts.length) {
      const { error } = await admin.from('production_items').insert(inserts);
      if (error) return NextResponse.json({ error: 'Could not add the types' }, { status: 500 });
    }
    await logAudit({
      actorId: user.id, action: 'production.types_changed', projectId: kind === 'project' ? id : undefined,
      resource: `${kind}:${id}`, newValue: { removed: remove, trashedRows: trashIds.length, added: inserts.map(i => i.type) },
    });
    return NextResponse.json({ ok: true, trashedRows: trashIds.length, added: inserts.length });
  }

  const update: Record<string, unknown> = {};
  if (typeof body.isUrgent === 'boolean') update.is_urgent = body.isUrgent;

  if ('name' in body) {
    const name = clean(body.name);
    if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    if (kind === 'project') {
      const { address } = splitName(block.name);
      update.name = address ? `${name} - ${address}` : name;
    } else if (kind === 'missing_extra') update.base_project_name = name;
    else update.name = name;
  }
  if ('address' in body) {
    const address = clean(body.address);
    if (kind === 'project') {
      const { head } = splitName(block.name);
      update.name = address ? `${head || block.code} - ${address}` : (head || block.code);
      update.site_location = address || null;
    } else update.address = address || null;
  }
  if ('bucket' in body) {
    const bucket = String(body.bucket ?? '');
    if (!BUCKETS.has(bucket)) return NextResponse.json({ error: 'Invalid region' }, { status: 400 });
    const current = kind === 'project' ? block.region : block.bucket;
    if (current === bucket) return NextResponse.json({ error: 'Project is already in this region' }, { status: 409 });
    update[kind === 'project' ? 'region' : 'bucket'] = bucket;
  }
  if (!Object.keys(update).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });

  // Two-way Trust link: the same change in the Trust System first (lib/trust/writeBack).
  const tPatch: Record<string, unknown> = {};
  if ('name' in body) tPatch[kind === 'missing_extra' ? 'legacyProjectName' : 'name'] = clean(body.name);
  if ('address' in body && kind !== 'missing_extra') tPatch.address = clean(body.address) || '';
  if ('is_urgent' in update && kind !== 'direct_order') tPatch.isUrgent = update.is_urgent;
  for (const r of [
    await pushBlock(admin, kind, id, { patch: tPatch }),
    ...('bucket' in body ? [await pushBlock(admin, kind, id, { patch: { bucket: String(body.bucket) }, path: 'move-region' })] : []),
  ]) {
    const failed = trustFailure(r);
    if (failed) return NextResponse.json({ error: failed.error }, { status: failed.status });
  }
  update.updated_at = now();

  const { error } = await admin.from(table).update(update).eq('id', id);
  if (error) return NextResponse.json({ error: 'Could not save the project' }, { status: 500 });
  await logAudit({
    actorId: user.id, action: 'production.block_updated', projectId: kind === 'project' ? id : undefined,
    resource: `${kind}:${id}`, newValue: update,
  });
  return NextResponse.json({ ok: true });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function changeProjectNo(admin: any, actorId: string, id: string, next: string) {
  if (!/^\d{1,6}$/.test(next) || Number(next) < 1) return NextResponse.json({ error: 'The project number must be a number' }, { status: 400 });
  next = String(Number(next));
  const { data: proj } = await admin.from('projects').select('id, code, name, trust_raw').eq('id', id).is('deleted_at', null).maybeSingle() as {
    data: { id: string; code: string; name: string | null; trust_raw: Record<string, unknown> | null } | null;
  };
  if (!proj) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  const oldNo = pfOwnerForProject(proj.code, proj.trust_raw?.projectNo as string | undefined);
  const newCode = codeWithNumber(proj.code, next);
  if (newCode === proj.code && oldNo === next) return NextResponse.json({ ok: true, unchanged: true });

  // Project numbers are global in T-ERP: refuse one that is used anywhere else.
  let used: Set<number>;
  try { used = await usedProjectNumbers(admin); } catch (e) {
    return NextResponse.json({ error: e instanceof ProjectNumberError ? e.message : 'Could not check the project number' }, { status: 503 });
  }
  if (used.has(Number(next))) return NextResponse.json({ error: `Project number ${next} is already used by another project` }, { status: 409 });
  const { data: clash } = await admin.from('projects').select('id').eq('code', newCode).neq('id', id).limit(1);
  if (clash?.length) return NextResponse.json({ error: `A project with the code ${newCode} already exists` }, { status: 409 });

  // Two-way Trust link: the Trust System project gets the new number first.
  const pushedNo = trustFailure(await pushBlock(admin, 'project', id, { patch: { projectNo: next } }));
  if (pushedNo) return NextResponse.json({ error: pushedNo.error }, { status: pushedNo.status });

  const { error } = await admin.from('projects').update({
    code: newCode, name: nameWithCode(proj.name, proj.code, newCode), updated_at: now(),
    ...(proj.trust_raw && proj.trust_raw.projectNo != null ? { trust_raw: { ...proj.trust_raw, projectNo: next } } : {}),
  }).eq('id', id);
  if (error) return NextResponse.json({ error: 'Failed to change project number' }, { status: 500 });

  // PF codes (trashed rows too: they hold their numbers), one row after another.
  const { data: rows } = await admin.from('production_items').select('id, pf_code').eq('project_id', id).eq('source', 'project')
    .like('pf_code', `%-${oldNo}-%`) as { data: { id: string; pf_code: string }[] | null };
  let rewritten = 0;
  for (const r of rows ?? []) {
    const pf = rewritePfCode(r.pf_code, oldNo, next);
    if (!pf) continue;
    const { error: e } = await admin.from('production_items').update({ pf_code: pf, updated_at: now() }).eq('id', r.id);
    if (!e) rewritten++;
  }
  await logAudit({
    actorId, action: 'production.project_no_changed', projectId: id, resource: `project:${id}`,
    oldValue: { code: proj.code, number: oldNo }, newValue: { code: newCode, number: next, pfCodesRewritten: rewritten },
  });
  return NextResponse.json({ ok: true, code: newCode, pfCodesRewritten: rewritten });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireProductionWrite(PROD_KEYS.deleteProjects);
  if (deny) return deny;
  const { id } = await params;
  const kind = kindOf(req);
  if (!kind) return NextResponse.json({ error: 'Invalid kind' }, { status: 400 });

  // Two-way Trust link: the Trust System project / case goes to its trash first.
  const failed = trustFailure(await pushBlock(admin, kind, id, { delete: true }));
  if (failed) return NextResponse.json({ error: failed.error }, { status: failed.status });

  const table = kind === 'project' ? 'projects' : 'production_cases';
  let q = admin.from(table).update({ deleted_at: now() }).eq('id', id).is('deleted_at', null);
  if (kind !== 'project') q = q.eq('kind', kind);
  const { data, error } = await q.select('id').maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not delete the project' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  await logAudit({ actorId: user.id, action: 'production.block_trashed', projectId: kind === 'project' ? id : undefined, resource: `${kind}:${id}` });
  return NextResponse.json({ ok: true });
}
