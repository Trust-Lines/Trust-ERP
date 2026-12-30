import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { requireUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed, type PermMap } from '@/lib/permissions/catalog';

/** Roles page → Trust Stock switches (GM 2026-12-30). */
export interface StockCan { prices: boolean; edit: boolean; delete: boolean }

export function stockCan(role: string | null, perms: PermMap | null): StockCan {
  return {
    prices: pageAllowed(role, perms, 'stock.view_prices'),
    edit: pageAllowed(role, perms, 'stock.edit'),
    delete: pageAllowed(role, perms, 'stock.delete'),
  };
}

/**
 * Trust Stock API: the same access as the page (page.management), and never tlines_pm — PF amounts
 * and vendor prices are internal cost data (AGENTS.md §2). `need` also requires that switch.
 */
export async function requireTrustStock(need?: keyof StockCan): Promise<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { user: User; admin: any; can: StockCan; deny: null }
  | { user: null; admin: null; can: null; deny: ReturnType<typeof NextResponse.json> }
> {
  const { user, unauth } = await requireUser();
  if (!user) return { user: null, admin: null, can: null, deny: unauth };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (data as { role?: string } | null)?.role ?? null;
  const perms = await getRolePermissions(admin, role);
  if (!role || role === 'tlines_pm' || !pageAllowed(role, perms, 'page.management')) {
    return { user: null, admin: null, can: null, deny: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  const can = stockCan(role, perms);
  if (need && !can[need]) {
    const what = { prices: 'see stock prices', edit: 'change Trust Stock', delete: 'delete from Trust Stock' }[need];
    return { user: null, admin: null, can: null, deny: NextResponse.json({ error: `Your role can't ${what} (Roles page → Trust Stock)` }, { status: 403 }) };
  }
  return { user, admin, can, deny: null };
}

/** "KYA - KAYA TEKNIK" (the page's vendor label) → the supplier with that code, or null. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function supplierFromLabel(admin: any, labelText: string | null): Promise<string | null> {
  const code = String(labelText ?? '').split(' - ')[0].trim();
  if (!code) return null;
  const { data } = await admin.from('suppliers').select('id').ilike('code', code).limit(1).maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}
