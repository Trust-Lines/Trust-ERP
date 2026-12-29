import { NextRequest, NextResponse } from 'next/server';
import { requireProductionWrite } from '@/lib/production/guard';
import { PROD_KEYS } from '@/lib/production/access';
import { logAudit } from '@/lib/audit/log';
import { pushCaseCreate, trustFailure } from '@/lib/trust/writeBack';
import { maybeSyncTrustProduction } from '@/lib/trust/productionSync';
import { pfOwnerForProject } from '@/lib/production/pfCode';
import { CASE_TYPES, caseTypeNames, doCode, doNumber, meCode, nextCaseIndex, type CaseType } from '@/lib/production/cases';
import { knownCustomTypes, resolveTypes } from '@/lib/production/customTypes';

export const dynamic = 'force-dynamic';

// Production Board → "+ Create Missing/Extra" and "+ Create Direct Order" (Trust System §20, §21):
//   POST { kind: 'missing_extra', caseType, baseProjectId? | (baseProjectNo + baseProjectName), bucket?, index?, types }
//   POST { kind: 'direct_order', number?, name, address?, bucket, types }
// The case gets one empty row per type (vendor-less, NOT SIGNED / NOT ORDERED), like a new project.
// Roles page → Production Board → "Create Missing/Extra & Direct Orders".

const BUCKETS = new Set(['TLINES_NE', 'TLINES_SE', 'TLINES_NW', 'CVW', 'TLINES_HQ', 'TLINES_TC']);
const clean = (v: unknown, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const now = () => new Date().toISOString();

/** The base-project picker of the Missing & Extra form: live projects, number + name + region. */
export async function GET() {
  const { admin, deny } = await requireProductionWrite(PROD_KEYS.createCases);
  if (deny) return deny;
  const { data } = await admin.from('projects').select('id, code, name, region')
    .is('deleted_at', null).or('is_archived.is.null,is_archived.eq.false')
    .order('created_at', { ascending: false }).limit(3000) as { data: { id: string; code: string; name: string | null; region: string | null }[] | null };
  return NextResponse.json({ projects: data ?? [] });
}

export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireProductionWrite(PROD_KEYS.createCases);
  if (deny) return deny;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const kind = body.kind === 'direct_order' ? 'direct_order' : body.kind === 'missing_extra' ? 'missing_extra' : null;
  if (!kind) return NextResponse.json({ error: 'Invalid kind' }, { status: 400 });

  const typeReq = Array.isArray(body.types) ? (body.types as { type?: string; customTypeCode?: string | null }[]) : [];
  const resolved = resolveTypes(typeReq, typeReq.length ? await knownCustomTypes(admin) : []);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  if (!resolved.types.length) return NextResponse.json({ error: 'Pick at least one type' }, { status: 400 });

  let row: Record<string, unknown>;
  if (kind === 'missing_extra') {
    const caseType = String(body.caseType ?? '').toUpperCase() as CaseType;
    if (!CASE_TYPES.includes(caseType)) return NextResponse.json({ error: 'Pick Missing, Extra or Replacement' }, { status: 400 });
    let baseId: string | null = null, baseNo: string, baseName: string, bucket = clean(body.bucket, 20);
    if (body.baseProjectId) {
      const { data: p } = await admin.from('projects').select('id, code, name, region, trust_raw').eq('id', String(body.baseProjectId)).is('deleted_at', null).maybeSingle() as {
        data: { id: string; code: string; name: string | null; region: string | null; trust_raw: { projectNo?: string } | null } | null;
      };
      if (!p) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      baseId = p.id;
      baseNo = pfOwnerForProject(p.code, p.trust_raw?.projectNo);
      const [head, ...rest] = String(p.name ?? '').split(' - ');
      baseName = (rest.join(' - ').trim() || head.trim() || p.code);
      bucket = bucket || p.region || '';
    } else {
      // A legacy project that isn't in T-ERP: its number and name typed in.
      baseNo = clean(body.baseProjectNo, 20).toUpperCase();
      baseName = clean(body.baseProjectName);
      if (!/^[A-Z0-9]+$/.test(baseNo)) return NextResponse.json({ error: 'Project number is required (letters and digits)' }, { status: 400 });
      if (!baseName) return NextResponse.json({ error: 'Project name is required' }, { status: 400 });
    }
    if (!BUCKETS.has(bucket)) return NextResponse.json({ error: 'Pick a region' }, { status: 400 });

    // Number within the base project + case type: the next one, or the one typed (if free).
    const { data: same } = await admin.from('production_cases').select('code, case_index, deleted_at')
      .eq('kind', 'missing_extra').eq('base_project_no', baseNo).eq('case_type', caseType) as {
        data: { code: string; case_index: number | null; deleted_at: string | null }[] | null;
      };
    let index = nextCaseIndex((same ?? []).map(c => c.case_index));
    if (body.index != null && body.index !== '') {
      const n = Number(body.index);
      if (!Number.isInteger(n) || n < 1 || n > 999) return NextResponse.json({ error: 'The case number must be 1 or more' }, { status: 400 });
      if ((same ?? []).some(c => c.case_index === n && !c.deleted_at)) return NextResponse.json({ error: `${meCode(baseNo, caseType, n)} already exists` }, { status: 409 });
      index = n;
    }
    row = {
      kind, code: meCode(baseNo, caseType, index), name: baseName, bucket, case_type: caseType, case_index: index,
      base_project_id: baseId, base_project_no: baseNo, base_project_name: baseName,
    };
  } else {
    const name = clean(body.name);
    const bucket = clean(body.bucket, 20);
    if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    if (!BUCKETS.has(bucket)) return NextResponse.json({ error: 'Pick a region' }, { status: 400 });
    const { data: dos } = await admin.from('production_cases').select('code, bucket, deleted_at').eq('kind', 'direct_order') as {
      data: { code: string; bucket: string | null; deleted_at: string | null }[] | null;
    };
    let n = (dos ?? []).reduce((m, d) => Math.max(m, doNumber(d.code) ?? 0), 0) + 1;
    if (body.number != null && body.number !== '') {
      const typed = doNumber(String(body.number).match(/^\d+$/) ? `DO-${body.number}` : String(body.number));
      if (!typed) return NextResponse.json({ error: 'The order number must look like DO-08' }, { status: 400 });
      n = typed;
    }
    const code = doCode(n);
    // One number once per region (Trust System).
    if ((dos ?? []).some(d => !d.deleted_at && d.bucket === bucket && doNumber(d.code) === n)) {
      return NextResponse.json({ error: `${code} already exists in this region` }, { status: 409 });
    }
    row = { kind, code, name, address: clean(body.address) || null, bucket };
  }

  // Two-way Trust link: made in the Trust System (same number), then copied here by the sync, so the
  // case and its rows carry their Trust ids. Without a Trust connection it is made in T-ERP only.
  const pushed = await pushCaseCreate(admin, kind, {
    caseType: row.case_type as string | undefined, caseIndex: row.case_index as number | undefined,
    baseProjectId: row.base_project_id as string | null | undefined, baseProjectNo: row.base_project_no as string | undefined,
    baseProjectName: row.base_project_name as string | undefined, code: row.code as string, name: row.name as string,
    address: row.address as string | null | undefined, bucket: String(row.bucket),
  }, resolved.types);
  const failedTrust = trustFailure(pushed);
  if (failedTrust && failedTrust.status !== 503) return NextResponse.json({ error: failedTrust.error }, { status: failedTrust.status });
  if ('ok' in pushed && pushed.ok) {
    await maybeSyncTrustProduction(admin, 'live', 0);
    const { data: copied } = await admin.from('production_cases').select('id, code').eq('trust_id', pushed.data.id).maybeSingle() as { data: { id: string; code: string } | null };
    await logAudit({
      actorId: user.id, action: 'production.case_created', resource: `${kind}:${copied?.id ?? pushed.data.id}`,
      newValue: { code: copied?.code ?? row.code, types: resolved.types.map(t => t.type), trustId: pushed.data.id },
    });
    return NextResponse.json({ ok: true, id: copied?.id ?? null, code: copied?.code ?? row.code });
  }

  const { data: created, error } = await admin.from('production_cases')
    .insert({ ...row, types: caseTypeNames(resolved.types.map(t => t.type)), created_at: now(), updated_at: now() })
    .select('id, code').single() as { data: { id: string; code: string } | null; error: { message: string } | null };
  if (error || !created) return NextResponse.json({ error: 'Could not create it' }, { status: 500 });

  const { error: itemsErr } = await admin.from('production_items').insert(resolved.types.map((t, i) => ({
    project_id: null, case_id: created.id, source: kind, type: t.type, custom_type_code: t.code,
    sort_index: i, po_sign_status: 'NOT_SIGNED',
  })));
  if (itemsErr) {
    // No half-made case on the board: it goes to the trash (never deleted).
    await admin.from('production_cases').update({ deleted_at: now() }).eq('id', created.id);
    return NextResponse.json({ error: 'Could not add its rows' }, { status: 500 });
  }
  await logAudit({
    actorId: user.id, action: 'production.case_created', resource: `${kind}:${created.id}`,
    newValue: { code: created.code, types: resolved.types.map(t => t.type) },
  });
  return NextResponse.json({ ok: true, id: created.id, code: created.code });
}
