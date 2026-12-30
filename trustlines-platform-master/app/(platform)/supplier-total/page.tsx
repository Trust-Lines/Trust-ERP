import { redirect } from 'next/navigation';
import { requirePage } from '@/lib/permissions/requirePage';
import { createClient } from '@/lib/supabase/server';
import { NO_PF_ROLES } from '@/lib/production/access';
import { SupplierTotalClient } from '@/components/platform/suppliers/SupplierTotalClient';

// Operations → Supplier Total: the Trust System's "Supplier Total" page (every vendor's production,
// paid, due now and due later). Vendor prices, so never for tlines_pm (AGENTS.md §2).
export default async function SupplierTotalPage() {
  await requirePage('page.supplier_total');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  const role = (data as { role: string | null } | null)?.role ?? null;
  if (!role || NO_PF_ROLES.has(role)) redirect('/dashboard');
  return <SupplierTotalClient />;
}
