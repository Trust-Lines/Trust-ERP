import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { requireUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';

/**
 * Trust Stock API: the same access as the page (page.management), and never tlines_pm — PF amounts
 * and vendor prices are internal cost data (AGENTS.md §2).
 */
export async function requireTrustStock(): Promise<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { user: User; admin: any; deny: null }
  | { user: null; admin: null; deny: ReturnType<typeof NextResponse.json> }
> {
  const { user, unauth } = await requireUser();
  if (!user) return { user: null, admin: null, deny: unauth };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (data as { role?: string } | null)?.role ?? null;
  const perms = await getRolePermissions(admin, role);
  if (!role || role === 'tlines_pm' || !pageAllowed(role, perms, 'page.management')) {
    return { user: null, admin: null, deny: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { user, admin, deny: null };
}

/** "KYA - KAYA TEKNIK" (the page's vendor label) → the supplier with that code, or null. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function supplierFromLabel(admin: any, labelText: string | null): Promise<string | null> {
  const code = String(labelText ?? '').split(' - ')[0].trim();
  if (!code) return null;
  const { data } = await admin.from('suppliers').select('id').ilike('code', code).limit(1).maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}
