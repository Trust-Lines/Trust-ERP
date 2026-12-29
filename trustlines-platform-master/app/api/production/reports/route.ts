import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/server';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { NO_PF_ROLES, productionAccess } from '@/lib/production/access';
import { createAdminClient } from '@/lib/supabase/admin';
import { NO_SUPPLIER, type PfGroupLite, type ReportEntry, type ReportSource } from '@/lib/production/reports';

export const dynamic = 'force-dynamic';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Operations → Reports: every Production Board row (Projects, Missing & Extra, Direct Orders) the
// role may see, flat, for the printable reports (lib/production/reports). Reports are built from PF
// codes, so never for tlines_pm. Prices only with "Money columns"; paid amounts only with Payments.
export async function GET() {
  const { user, unauth } = await requireUser();
  if (!user) return unauth;
  const admin = createAdminClient() as any;
  const { data: prof } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (prof as { role?: string } | null)?.role ?? null;
  const perms = await getRolePermissions(admin, role);
  if (!pageAllowed(role, perms, 'page.reports') || NO_PF_ROLES.has(role ?? '')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const acc = productionAccess(role, perms);
  const payments = pageAllowed(role, perms, 'page.payments');
  const money = acc.viewMoney || payments;
  const sources: Record<ReportSource, boolean> = payments || !pageAllowed(role, perms, 'page.production')
    ? { P: true, ME: true, DO: true }
    : { P: acc.tabProjects, ME: acc.tabMissingExtra, DO: acc.tabDirectOrders };

  const half = (y: number | null, h: string | null) => (y && h ? `${y}:${h}` : 'UNASSIGNED');

  // Board projects: not deleted, not archived, not drafts (unless already sent to Trust).
  const { data: projects } = await admin.from('projects')
    .select('id, code, half_of_year, half_year')
    .is('deleted_at', null)
    .or('is_archived.is.null,is_archived.eq.false')
    .or('is_draft.is.null,is_draft.eq.false,delivered_to_trust_at.not.is.null')
    .limit(5000) as { data: { id: string; code: string; half_of_year: string | null; half_year: number | null }[] | null };
  const { data: cases } = await admin.from('production_cases')
    .select('id, kind, code, half_of_year, half_year').is('deleted_at', null).limit(5000) as {
      data: { id: string; kind: string; code: string; half_of_year: string | null; half_year: number | null }[] | null;
    };
  const projectById = new Map((projects ?? []).map(p => [p.id, p]));
  const caseById = new Map((cases ?? []).map(c => [c.id, c]));

  const pay = payments ? ', paid_usd1, paid_usd2, paid_tl1, paid_tl2' : '';
  const items: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('production_items')
      .select(`id, project_id, case_id, source, type, vendor_id, pf_code, order_type, status, std, pf_usd, pf_tl, invoice, invoice_tl, trust_id${pay}`)
      .is('deleted_at', null).order('id').range(from, from + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    items.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }

  const vendorIds = [...new Set(items.map(i => i.vendor_id).filter(Boolean))];
  const vendor = new Map<string, string>();
  for (let i = 0; i < vendorIds.length; i += 300) {
    const { data } = await admin.from('suppliers').select('id, code, name').in('id', vendorIds.slice(i, i + 300));
    for (const v of data ?? []) vendor.set(v.id, v.code ? `${v.code} - ${v.name ?? ''}`.trim() : (v.name || NO_SUPPLIER));
  }

  // Auto-seeded T-ERP placeholder rows (no Trust id, no vendor) step aside once their type has a real row — as on the board.
  const typesWithVendor = new Set(items.filter(i => i.source === 'project' && i.vendor_id).map(i => `${i.project_id}|${i.type}`));
  const num = (v: unknown) => Number(v) || 0;

  const entries: ReportEntry[] = [];
  for (const it of items) {
    let source: ReportSource; let projectNo: string; let projectId: string | null = null; let h: string;
    if (it.source === 'project') {
      const p = projectById.get(it.project_id);
      if (!p || !sources.P) continue;
      if (!it.trust_id && !it.vendor_id && typesWithVendor.has(`${it.project_id}|${it.type}`)) continue;
      source = 'P'; projectNo = p.code; projectId = p.id; h = half(p.half_year, p.half_of_year);
    } else {
      const c = caseById.get(it.case_id);
      if (!c) continue;
      source = c.kind === 'direct_order' ? 'DO' : 'ME';
      if (!sources[source]) continue;
      projectNo = c.code; h = half(c.half_year, c.half_of_year);
    }
    entries.push({
      source, projectNo, projectId, half: h,
      type: it.type, pfCode: it.pf_code, orderType: it.order_type, status: it.status ?? '', std: it.std,
      supplier: it.vendor_id ? (vendor.get(it.vendor_id) ?? NO_SUPPLIER) : NO_SUPPLIER,
      pfUsd: money ? num(it.pf_usd) : 0, pfTl: money ? num(it.pf_tl) : 0,
      invoice: money ? num(it.invoice) : 0, invoiceTl: money ? num(it.invoice_tl) : 0,
      paidUsd1: payments ? num(it.paid_usd1) : 0, paidUsd2: payments ? num(it.paid_usd2) : 0,
      paidTl1: payments ? num(it.paid_tl1) : 0, paidTl2: payments ? num(it.paid_tl2) : 0,
    });
  }

  // PF Groups (Group by: Group).
  const [{ data: g }, { data: m }] = await Promise.all([
    admin.from('production_pf_groups').select('id, number').order('number', { ascending: true }),
    admin.from('production_pf_group_members').select('group_id, rank, project_id, type'),
  ]);
  const groups: PfGroupLite[] = (g ?? []).map((x: any) => ({
    id: x.id, number: x.number,
    members: (m ?? []).filter((y: any) => y.group_id === x.id && projectById.has(y.project_id))
      .map((y: any) => ({ rank: y.rank, projectId: y.project_id, projectCode: projectById.get(y.project_id)!.code, type: y.type })),
  }));

  return NextResponse.json(
    { entries, groups, can: { money, payment: payments } },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
