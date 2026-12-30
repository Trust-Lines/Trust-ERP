import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { NO_PF_ROLES } from '@/lib/production/access';
import { computeSupplierTotals, type TotalItem, type TotalVendor } from '@/lib/suppliers/supplierTotal';

export const dynamic = 'force-dynamic';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Operations → Supplier Total (lib/suppliers/supplierTotal.ts): every vendor's production, paid,
// remaining and future, from the Production Board (Projects, Direct Order, Missing & Extra) and
// Trust Stock. The page and this route use one switch, "Supplier Total" (GM 2026-12-30); vendor
// prices, so never tlines_pm. Computed from the database on every call: no cache.
const ITEM_COLS = 'id, vendor_id, pf_code, status, pf_sign_status, payment_rule, pf_usd, pf_tl, invoice, invoice_tl, paid_usd1, paid_usd2, paid_tl1, paid_tl2';

async function readAll(admin: any, table: string, cols: string, filter: (q: any) => any): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await filter(admin.from(table).select(cols)).order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

export async function GET() {
  const { user, unauth } = await requireUser();
  if (!user) return unauth;
  const admin = createAdminClient() as any;
  const { data: prof } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (prof as { role?: string } | null)?.role ?? null;
  const perms = await getRolePermissions(admin, role);
  if (!pageAllowed(role, perms, 'page.supplier_total') || NO_PF_ROLES.has(role ?? '')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const [suppliers, projects, cases, groups, prodItems, stockItems] = await Promise.all([
      readAll(admin, 'suppliers', 'id, code, name, is_active', q => q),
      // Deleted projects drop out; drafts only once they were sent to Trust (as on the board).
      // Archived projects stay: what is owed to a vendor does not go away with the archive.
      readAll(admin, 'projects', 'id, code', q => q.is('deleted_at', null)
        .or('is_draft.is.null,is_draft.eq.false,delivered_to_trust_at.not.is.null')),
      readAll(admin, 'production_cases', 'id, kind, code', q => q.is('deleted_at', null)),
      readAll(admin, 'trust_stock_groups', 'id, code', q => q.is('deleted_at', null)),
      readAll(admin, 'production_items', `${ITEM_COLS}, source, project_id, case_id`, q => q.is('deleted_at', null).not('vendor_id', 'is', null)),
      readAll(admin, 'trust_stock_items', `${ITEM_COLS}, group_id, vendor_label`, q => q.is('deleted_at', null)),
    ]);

    const vendors: TotalVendor[] = suppliers.map(s => ({ id: s.id, code: s.code ?? null, name: s.name ?? '', active: s.is_active !== false }));
    const byCode = new Map(vendors.filter(v => v.code).map(v => [v.code!.trim().toUpperCase(), v.id]));
    const projectById = new Map(projects.map(p => [p.id, p]));
    const caseById = new Map(cases.map(c => [c.id, c]));
    const groupById = new Map(groups.map(g => [g.id, g]));

    const money = (it: any) => ({
      id: it.id, pfCode: it.pf_code ?? null, status: it.status ?? null, pfSignStatus: it.pf_sign_status ?? null,
      paymentRule: it.payment_rule ?? null, pfUsd: it.pf_usd, pfTl: it.pf_tl, invoice: it.invoice, invoiceTl: it.invoice_tl,
      paidUsd1: it.paid_usd1, paidUsd2: it.paid_usd2, paidTl1: it.paid_tl1, paidTl2: it.paid_tl2,
    });

    const items: TotalItem[] = [];
    for (const it of prodItems) {
      if (it.case_id) {
        const c = caseById.get(it.case_id);
        if (!c) continue;
        items.push({ ...money(it), source: c.kind === 'direct_order' ? 'DO' : 'ME', vendorId: it.vendor_id, ref: c.code, projectId: null });
      } else {
        const p = projectById.get(it.project_id);
        if (!p) continue;
        const source = it.source === 'direct_order' ? 'DO' : it.source === 'missing_extra' ? 'ME' : 'P';
        items.push({ ...money(it), source, vendorId: it.vendor_id, ref: p.code, projectId: p.id });
      }
    }
    for (const it of stockItems) {
      const g = groupById.get(it.group_id);
      if (!g) continue;
      // Lines whose supplier didn't match on import keep "KYA - KAYA TEKNIK": match by its code.
      const vendorId = it.vendor_id
        ?? byCode.get(String(it.vendor_label ?? '').split(' - ')[0].trim().toUpperCase())
        ?? null;
      if (!vendorId) continue;
      items.push({ ...money(it), source: 'ST', vendorId, ref: g.code, projectId: null });
    }

    return NextResponse.json(computeSupplierTotals(vendors, items), { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
