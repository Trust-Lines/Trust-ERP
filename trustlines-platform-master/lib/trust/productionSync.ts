// Live copy of the Trust System Projects board (Projects, Missing & Extra, Direct Orders, MULTIPLIER)
// into T-ERP's production tables, accounting columns included. The Trust System is the master until
// it is retired: a Trust record overwrites its T-ERP copy. Rows made in T-ERP (no trust_id) are never
// touched.
//
// Trust System: this file only reads it (about seven GETs per run; the API allows 200/min). Writes from
// T-ERP go to Trust through lib/trust/writeBack.ts (two-way link, GM 2026-12-29).
// T-ERP:
//   • a Trust project that matches a T-ERP project (its trust id, else the same number) gets its Trust
//     fields and rows; one T-ERP doesn't have yet becomes a T-ERP project (composeProjectCode), its
//     Dropbox path the Trust one, no folders created.
//   • a row is written only when it changed in Trust (its updatedAt), moved, or was archived here.
//   • a copied row whose Trust record is gone (or deleted in Trust) is archived (deleted_at), only
//     inside the projects and cases this run read — never removed.
//   • Direct Orders and Missing & Extra cases are production_cases with their rows.
//
// Run by the board (at most every RUN_EVERY_S seconds, lib below), by /api/cron/trust-sync and by
// scripts/copy-trust-production.mts.
import { composeProjectCode, SERVICE_LINES } from '../regions';
import { trustConnection } from './board';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const TYPE: Record<string, string> = {
  MILLWORK: 'Millwork', SHELVING: 'Shelving', CEILING: 'Ceiling', IMAGE: 'Image', FURNITURE: 'Furniture', DECORATION: 'Decoration',
};
const CATEGORY: Record<string, string> = { MILLWORK: 'M1', SHELVING: 'S1', CEILING: 'C1', IMAGE: 'I1' };
const BUCKETS = new Set(['TLINES_NE', 'TLINES_SE', 'TLINES_NW', 'CVW', 'TLINES_HQ', 'TLINES_TC']);
const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const digits = (s: unknown) => (String(s ?? '').match(/\d+/) || [''])[0];
const bucket = (b: unknown) => (BUCKETS.has(String(b)) ? String(b) : null);
const key = (s: unknown) => String(s ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
/** "STNW 408 MARKET" → "408 MARKET": a T-ERP code minus its service line + region prefix. */
export const codeSuffix = (code: unknown) => key(code).replace(/^(ST|PS|DS)(NE|SE|NW|W|HQ|TC)?\s+/, '');

export function itemRow(it: Any, i: number, owner: { project_id: string | null; case_id: string | null; source: string }, vendorId: (id: string | null) => string | null, now: string) {
  const type = it.type ? (TYPE[it.type] ?? it.type) : (it.customType?.name ?? 'Custom');
  return {
    ...owner,
    trust_id: it.id,
    type,
    custom_type_code: it.type ? null : (it.customType?.code ?? null),
    vendor_id: vendorId(it.vendorId ?? null),
    pf_code: it.pfCode || null,
    order_type: it.orderType || null,
    po_sign_status: it.poSignStatus || 'NOT_SIGNED',
    pf_sign_status: it.pfSignStatus || 'NOT_SIGNED',
    status: it.status || 'NOT_ORDERED',
    std: day(it.std), etd: day(it.etd), rtr: day(it.rtr), rtd: day(it.rtd), rdy: day(it.rdy), ftd: day(it.ftd), snd: day(it.snd),
    po_usd: num(it.poUsd),
    pf_usd: num(it.pfUsd) ?? 0, pf_tl: num(it.pfTl) ?? 0, invoice: num(it.invoice) ?? 0, invoice_tl: num(it.invoiceTl) ?? 0,
    payment_rule: it.paymentRule || null,
    container_no: it.containerNo || null,
    container_date: day(it.containerDate),
    status_note: it.statusNote || null,
    price_notes: it.priceNotes ?? null,
    // Accounting (the Payments "green table").
    paid_usd1: num(it.paidUsd1), paid_usd2: num(it.paidUsd2), paid_tl1: num(it.paidTl1), paid_tl2: num(it.paidTl2),
    paid_usd1_date: day(it.paidUsd1Date), paid_usd2_date: day(it.paidUsd2Date), paid_tl1_date: day(it.paidTl1Date), paid_tl2_date: day(it.paidTl2Date),
    invoice_number: it.invoiceNumber || null,
    invoice_transaction_no: it.invoiceTransactionNo || null,
    invoice_date: day(it.invoiceDate),
    quick_book: it.quickBook || null,
    due_paid: !!it.duePaid,
    description: it.description || null,
    price_list_code: it.priceListCode || null,
    sort_index: i,
    trust_raw: it,
    trust_synced_at: now,
    deleted_at: it.deletedAt ? now : null,
    updated_at: now,
  };
}

/**
 * The Trust copy read by this sync is OLDER than the one T-ERP already holds: a save on the board
 * (lib/trust/writeBack) or a later sync stored a newer one while this sync was reading. Never write
 * it back, or the user's change flips back for a moment (GM 2026-12-29). Unparseable stamps: not older.
 */
export function isOlderStamp(incoming: string | null | undefined, stored: string | null | undefined): boolean {
  const a = Date.parse(String(incoming ?? '')), b = Date.parse(String(stored ?? ''));
  return Number.isFinite(a) && Number.isFinite(b) && a < b;
}

interface Existing { id: string; trust_id: string; project_id: string | null; case_id: string | null; deleted_at: string | null; vendor_id: string | null; u: string | null }

/** Which copied rows need writing: new, changed in Trust, moved, archived here, or a vendor found since. */
export function rowsToWrite<R extends { trust_id: string; project_id: string | null; case_id: string | null; deleted_at: string | null; vendor_id: string | null; trust_raw: Any }>(
  rows: R[], have: Map<string, Existing>, full: boolean,
): { updates: (R & { id: string })[]; inserts: R[] } {
  const updates: (R & { id: string })[] = [];
  const inserts: R[] = [];
  for (const r of rows) {
    const e = have.get(r.trust_id);
    if (!e) { inserts.push(r); continue; }
    if (isOlderStamp(r.trust_raw?.updatedAt, e.u)) continue;
    const changed = full
      || (e.u ?? null) !== (r.trust_raw?.updatedAt ?? null)
      || e.project_id !== r.project_id || e.case_id !== r.case_id
      || !!e.deleted_at !== !!r.deleted_at
      || (!e.vendor_id && !!r.vendor_id);
    if (changed) updates.push({ ...r, id: e.id });
  }
  return { updates, inserts };
}

export interface TrustSyncReport {
  ok: boolean;
  error?: string;
  trustCalls: number;
  projects: { read: number; created: string[]; updated: number };
  rows: { read: number; inserted: number; updated: number; archived: number };
  cases: { read: number; written: number };
  multipliers: number;
  vendorsMissing: string[];
  ms: number;
}

/** Read the Trust board and bring T-ERP's copy up to date. `full` rewrites every row. */
export async function syncTrustProduction(db: Any, opts: { full?: boolean; dry?: boolean } = {}): Promise<TrustSyncReport> {
  const t0 = Date.now();
  const now = new Date().toISOString();
  const report: TrustSyncReport = {
    ok: false, trustCalls: 0, projects: { read: 0, created: [], updated: 0 }, rows: { read: 0, inserted: 0, updated: 0, archived: 0 },
    cases: { read: 0, written: 0 }, multipliers: 0, vendorsMissing: [], ms: 0,
  };
  const conn = trustConnection();
  if ('error' in conn) return { ...report, error: conn.error, ms: Date.now() - t0 };
  const { base, key: apiKey } = conn;

  async function trustGet(path: string): Promise<Any> {
    report.trustCalls++;
    const res = await fetch(base + path, { method: 'GET', headers: { 'X-API-Key': apiKey, Accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) throw new Error(`Trust GET ${path} → ${res.status}`);
    return res.json();
  }

  try {
    // ── Trust System, read only ──
    const first = await trustGet('/projects?page=1&limit=50');
    const trustProjects: Any[] = [...(first.data ?? [])];
    for (let p = 2; p <= (first.meta?.totalPages ?? 1); p++) trustProjects.push(...((await trustGet(`/projects?page=${p}&limit=50`)).data ?? []));
    const meBySection: Record<string, Any[]> = await trustGet('/missing-extra/cases');
    const doResp: Any = await trustGet('/direct-orders');
    const trustVendors: Any[] = await trustGet('/vendors');
    const trustMargins: { projectId: string; typeKey: string; value: number | string | null }[] = await trustGet('/project-margins');
    const meCases = Object.values(meBySection ?? {}).flat();
    const directOrders: Any[] = (doResp?.sections ?? []).flatMap((s: Any) => (s.projects ?? []).map((p: Any) => ({ ...p, bucket: p.bucket ?? s.section })));
    // A partial answer must not archive rows: every list has to be there.
    if (!trustProjects.length) throw new Error('Trust returned no projects');
    report.projects.read = trustProjects.length;
    report.cases.read = meCases.length + directOrders.length;

    // ── T-ERP state ──
    const { data: terpProjects, error: pErr } = await db.from('projects')
      .select('id, code, name, region, trust_project_id, deleted_at, u:trust_raw->>updatedAt').limit(5000);
    if (pErr) throw new Error(`projects: ${pErr.message}`);
    const { data: suppliers } = await db.from('suppliers').select('id, code').limit(5000);
    const live = (terpProjects as Any[]).filter(p => !p.deleted_at);
    const supplierByCode = new Map((suppliers as Any[] ?? []).filter(s => s.code).map(s => [String(s.code).toUpperCase(), s.id]));
    const trustVendorCode = new Map(trustVendors.map(v => [v.id, String(v.code ?? '').toUpperCase()]));
    const vendorMissing = new Set<string>();
    const vendorId = (trustId: string | null) => {
      if (!trustId) return null;
      const code = trustVendorCode.get(trustId);
      const id = code ? supplierByCode.get(code) : undefined;
      if (!id) vendorMissing.add(code || trustId);
      return id ?? null;
    };

    // Match Trust projects to T-ERP projects, one to one.
    const byTrustId = new Map(live.filter(p => p.trust_project_id).map(p => [p.trust_project_id, p]));
    const byNum = new Map<string, Any[]>();
    for (const p of live) { const n = digits(p.code); if (n) byNum.set(n, [...(byNum.get(n) ?? []), p]); }
    const bySuffix = new Map<string, Any[]>();
    for (const p of live) bySuffix.set(codeSuffix(p.code), [...(bySuffix.get(codeSuffix(p.code)) ?? []), p]);
    const taken = new Set<string>([...byTrustId.values()].map(p => p.id));
    const matchOf = new Map<string, Any>();
    for (const tp of trustProjects) {
      const own = byTrustId.get(tp.id);
      if (own) { matchOf.set(tp.id, own); continue; }
      const same = bySuffix.get(key(tp.projectNo)) ?? [];
      const pick = same.length === 1 && !same[0].trust_project_id ? same[0] : null;
      if (pick && !taken.has(pick.id)) { matchOf.set(tp.id, pick); taken.add(pick.id); }
    }
    const toCreate = trustProjects.filter(tp => !matchOf.has(tp.id));
    const usedCodes = new Set(live.map(p => String(p.code)));
    const createCode = new Map<string, { code: string; line: string }>();
    for (const tp of toCreate) {
      const line = SERVICE_LINES.find(s => s.dropboxSection === tp.dropboxSection)?.value ?? 'store_maker';
      const plain = /^\s*\d+\s*$/.test(String(tp.projectNo));
      let code = plain
        ? composeProjectCode(line, tp.bucket, Number(digits(tp.projectNo)))
        : `${composeProjectCode(line, tp.bucket)} ${key(tp.projectNo)}`.trim();
      if (usedCodes.has(code)) code = `${code} (Trust)`;
      usedCodes.add(code);
      createCode.set(tp.id, { code, line });
    }
    report.projects.created = toCreate.map(tp => createCode.get(tp.id)!.code);
    if (opts.dry) {
      report.rows.read = trustProjects.reduce((n, p) => n + (p.items?.length ?? 0), 0);
      return { ...report, ok: true, vendorsMissing: [], ms: Date.now() - t0 };
    }

    // ── Projects ──
    const terpIdOf = new Map<string, string>();
    for (const tp of trustProjects) {
      const meta = {
        trust_project_id: tp.id, is_urgent: !!tp.isUrgent, half_of_year: tp.halfOfYear ?? null, half_year: tp.halfYear ?? null,
        production_container_date: day(tp.containerDate), trust_raw: (({ items: _items, ...rest }) => rest)(tp),
      };
      const m = matchOf.get(tp.id);
      if (m) {
        terpIdOf.set(tp.id, m.id);
        if (!opts.full && m.trust_project_id === tp.id && (m.u ?? null) === (tp.updatedAt ?? null)) continue;
        if (m.trust_project_id === tp.id && isOlderStamp(tp.updatedAt, m.u)) continue;
        const { error } = await db.from('projects').update({ ...meta, ...(m.region ? {} : { region: bucket(tp.bucket) }) }).eq('id', m.id);
        if (error) throw new Error(`project ${m.code}: ${error.message}`);
        report.projects.updated++;
      } else {
        const { code, line } = createCode.get(tp.id)!;
        const addr = tp.address || tp.name;
        const { data, error } = await db.from('projects').insert({
          ...meta, code, name: `${code} - ${addr}`, site_location: tp.address || null,
          region: bucket(tp.bucket), service_line: line,
          categories: (tp.types ?? []).map((t: string) => CATEGORY[t]).filter(Boolean),
          dropbox_root_path: tp.dropboxPath || null, is_draft: false, is_archived: false, hard_deadline: false,
          current_phase: 'production',
        }).select('id').single();
        if (error) throw new Error(`create ${code}: ${error.message}`);
        terpIdOf.set(tp.id, data.id);
      }
    }

    // ── Cases ──
    const caseTrustIds = [...meCases.map(c => c.id), ...directOrders.map(d => d.id)];
    const caseHave = new Map<string, { id: string; u: string | null; deleted_at: string | null }>();
    for (let i = 0; i < caseTrustIds.length; i += 200) {
      const { data, error } = await db.from('production_cases').select('id, trust_id, deleted_at, u:trust_raw->>updatedAt').in('trust_id', caseTrustIds.slice(i, i + 200));
      if (error) throw new Error(`production_cases lookup: ${error.message}`);
      for (const r of data ?? []) caseHave.set(r.trust_id, r);
    }
    async function upsertCase(row: Any): Promise<string> {
      const e = caseHave.get(row.trust_id);
      if (e && !opts.full && !e.deleted_at && (e.u ?? null) === (row.trust_raw?.updatedAt ?? null)) return e.id;
      if (e && !e.deleted_at && isOlderStamp(row.trust_raw?.updatedAt, e.u)) return e.id;
      const q = e
        ? db.from('production_cases').update(row).eq('id', e.id).select('id').single()
        : db.from('production_cases').insert(row).select('id').single();
      const { data, error } = await q;
      if (error) throw new Error(`case ${row.code}: ${error.message}`);
      report.cases.written++;
      return data.id;
    }
    const projectByNo = (no: unknown) => { const hits = byNum.get(digits(no)) ?? []; return hits.length === 1 ? hits[0].id : null; };

    const rows: Any[] = trustProjects.flatMap(tp => (tp.items ?? []).map((it: Any, i: number) =>
      itemRow(it, i, { project_id: terpIdOf.get(tp.id)!, case_id: null, source: 'project' }, vendorId, now)));
    const caseIds: string[] = [];
    for (const c of meCases) {
      const base = (c.baseProjectId && terpIdOf.get(c.baseProjectId)) || projectByNo(c.baseProjectNo);
      const id = await upsertCase({
        kind: 'missing_extra', code: c.derivedProjectCode, name: c.baseProjectName ?? null, bucket: bucket(c.section),
        case_type: c.caseType ?? null, case_index: c.caseIndex ?? null, base_project_id: base, base_project_no: c.baseProjectNo ?? null,
        base_project_name: c.baseProjectName ?? null, types: c.types ?? [], half_of_year: c.halfOfYear ?? null, half_year: c.halfYear ?? null,
        trust_id: c.id, trust_raw: (({ items: _items, ...rest }) => rest)(c), created_at: c.createdAt, updated_at: now, deleted_at: null,
      });
      caseIds.push(id);
      rows.push(...(c.items ?? []).map((it: Any, i: number) => itemRow(it, i, { project_id: base, case_id: id, source: 'missing_extra' }, vendorId, now)));
    }
    for (const d of directOrders) {
      const id = await upsertCase({
        kind: 'direct_order', code: d.projectNo, name: d.name ?? null, address: d.address ?? null, bucket: bucket(d.bucket),
        types: d.types ?? [], is_urgent: !!d.isUrgent, half_of_year: d.halfOfYear ?? null, half_year: d.halfYear ?? null,
        container_date: day(d.containerDate), trust_id: d.id, trust_raw: (({ items: _items, ...rest }) => rest)(d),
        created_at: d.createdAt, updated_at: now, deleted_at: null,
      });
      caseIds.push(id);
      rows.push(...(d.items ?? []).map((it: Any, i: number) => itemRow(it, i, { project_id: null, case_id: id, source: 'direct_order' }, vendorId, now)));
    }
    report.rows.read = rows.length;

    // ── Rows: write what changed ──
    const have = new Map<string, Existing>();
    const ids = rows.map(r => r.trust_id);
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await db.from('production_items')
        .select('id, trust_id, project_id, case_id, deleted_at, vendor_id, u:trust_raw->>updatedAt').in('trust_id', ids.slice(i, i + 200));
      if (error) throw new Error(`production_items lookup: ${error.message}`);
      for (const r of data ?? []) have.set(r.trust_id, r);
    }
    const { updates, inserts } = rowsToWrite(rows, have, !!opts.full);
    for (let i = 0; i < updates.length; i += 100) {
      const { error } = await db.from('production_items').upsert(updates.slice(i, i + 100), { onConflict: 'id' });
      if (error) throw new Error(`production_items update: ${error.message}`);
    }
    for (let i = 0; i < inserts.length; i += 100) {
      const { error } = await db.from('production_items').insert(inserts.slice(i, i + 100));
      if (error) throw new Error(`production_items insert: ${error.message}`);
    }
    report.rows.updated = updates.length;
    report.rows.inserted = inserts.length;

    // ── Copied rows whose Trust record is gone: archive (only in the projects/cases read now) ──
    const seen = new Set(ids);
    const owners: [string, string[]][] = [
      ['project_id', [...new Set(terpIdOf.values())]],
      ['case_id', caseIds],
    ];
    for (const [col, list] of owners) {
      for (let i = 0; i < list.length; i += 100) {
        let q = db.from('production_items').select('id, trust_id').in(col, list.slice(i, i + 100))
          .not('trust_id', 'is', null).is('deleted_at', null)
          // Rows added or saved after this sync began reading may not be in what it read.
          .lt('updated_at', now);
        if (col === 'project_id') q = q.eq('source', 'project');
        const { data, error } = await q;
        if (error) throw new Error(`production_items gone lookup: ${error.message}`);
        const gone = (data ?? []).filter((r: Any) => !seen.has(r.trust_id)).map((r: Any) => r.id);
        if (gone.length) {
          const { error: aErr } = await db.from('production_items').update({ deleted_at: now, updated_at: now }).in('id', gone);
          if (aErr) throw new Error(`archive gone rows: ${aErr.message}`);
          report.rows.archived += gone.length;
        }
      }
    }

    // ── MULTIPLIER ("type:<name>" / "custom:<customTypeId>" / "__TOTAL__" → the board's type name) ──
    const customName = new Map<string, string>();
    for (const tp of trustProjects) for (const it of tp.items ?? []) if (it.customType?.id) customName.set(it.customType.id, it.customType.name);
    const marginRows = (trustMargins ?? []).flatMap(m => {
      const pid = terpIdOf.get(m.projectId);
      if (!pid || m.value == null) return [];
      const k = m.typeKey === '__TOTAL__' ? '__TOTAL__'
        : m.typeKey.startsWith('custom:') ? (customName.has(m.typeKey.slice(7)) ? `type:${customName.get(m.typeKey.slice(7))}` : null)
        : m.typeKey.startsWith('type:') ? `type:${TYPE[m.typeKey.slice(5).toUpperCase()] ?? m.typeKey.slice(5)}` : null;
      return k ? [{ project_id: pid, type_key: k, value: Number(m.value), updated_at: now }] : [];
    });
    if (marginRows.length) {
      const { error } = await db.from('production_project_margins').upsert(marginRows, { onConflict: 'project_id,type_key' });
      if (error) throw new Error(`production_project_margins: ${error.message}`);
    }
    report.multipliers = marginRows.length;
    report.vendorsMissing = [...vendorMissing];
    return { ...report, ok: true, ms: Date.now() - t0 };
  } catch (e) {
    return { ...report, error: e instanceof Error ? e.message : String(e), ms: Date.now() - t0 };
  }
}

/** Seconds between two runs at most (the board asks on every load; the cron every 5 minutes). */
export const RUN_EVERY_S = 45;
const STATE_ID = 'trust_production';

/**
 * Run the sync unless one ran or started in the last RUN_EVERY_S seconds (a row in
 * dropbox_sync_state is the lock: id 'trust_production', locked_until = next allowed run, cursor =
 * the last report). Writes one audit_log row when something changed.
 */
export async function maybeSyncTrustProduction(db: Any, by: 'board' | 'cron' | 'live', minGapS?: number): Promise<TrustSyncReport | null> {
  const nowIso = new Date().toISOString();
  await db.from('dropbox_sync_state').upsert({ id: STATE_ID }, { onConflict: 'id', ignoreDuplicates: true });
  // 'live' (a change just made in Trust or through T-ERP): run unless one started in the last minGapS
  // seconds, whatever the board's 45 s pace says.
  let lock = db.from('dropbox_sync_state')
    .update({ locked_until: new Date(Date.now() + RUN_EVERY_S * 1000).toISOString(), updated_at: nowIso })
    .eq('id', STATE_ID);
  lock = minGapS === undefined ? lock.or(`locked_until.is.null,locked_until.lt.${nowIso}`)
    : minGapS > 0 ? lock.lt('updated_at', new Date(Date.now() - minGapS * 1000).toISOString()) : lock;
  const { data: got } = await lock.select('id');
  if (!got?.length) return null;
  const r = await syncTrustProduction(db);
  await db.from('dropbox_sync_state').update({ cursor: JSON.stringify({ at: nowIso, by, ...r }), updated_at: new Date().toISOString() }).eq('id', STATE_ID);
  const changed = r.projects.created.length + r.projects.updated + r.rows.inserted + r.rows.updated + r.rows.archived + r.cases.written;
  if (changed || !r.ok) {
    await db.from('audit_log').insert({
      actor_id: null, action: r.ok ? 'production.trust_synced' : 'production.trust_sync_failed', resource: 'production_items',
      new_value: { by, ...r },
    });
  }
  if (!r.ok) console.error('[trust-sync]', r.error);
  return r;
}
