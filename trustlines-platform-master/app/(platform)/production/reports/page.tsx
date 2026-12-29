import { redirect } from 'next/navigation';
import { requirePage } from '@/lib/permissions/requirePage';
import { createClient } from '@/lib/supabase/server';
import { NO_PF_ROLES } from '@/lib/production/access';
import { ReportsClient } from '@/components/platform/production/reports/ReportsClient';

// Operations → Reports: the Trust System "Reports" page (printable A4 reports from the Production
// Board's rows). Built from PF codes and vendor prices, so never for tlines_pm (AGENTS.md §2).
export default async function ProductionReportsPage() {
  await requirePage('page.reports');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  const role = (data as { role: string | null } | null)?.role ?? null;
  if (!role || NO_PF_ROLES.has(role)) redirect('/dashboard');
  return <ReportsClient />;
}
