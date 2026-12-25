import { redirect } from 'next/navigation';
import { getVerifiedUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { PROJECT_OPEN_KEY, PROJECT_TO_TRUST_KEY } from '@/lib/projects/quickOpenShared';
import { QuickProjectForm } from '@/components/platform/projects/QuickProjectForm';
import { loadRequiredFields } from '@/lib/settings/projectRequired';

// Dashboard → New project: the short form, plus where the project starts on the board. It stays
// on the T-Lines side (Clients Opportunity / Finalization) unless "Send to Trust now" is picked.
export default async function DashboardNewProjectPage() {
  await requirePage(PROJECT_OPEN_KEY);
  const user = await getVerifiedUser();
  if (!user) redirect('/login');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const [{ data }, required, me] = await Promise.all([
    admin.from('profiles').select('id, full_name, role').in('role', ['tlines_pm', 'trustlines_pm']).eq('is_active', true).order('full_name'),
    loadRequiredFields(admin),
    admin.from('profiles').select('role').eq('id', user.id).maybeSingle(),
  ]);
  const role = (me.data as { role?: string } | null)?.role ?? null;
  const canSendToTrust = pageAllowed(role, await getRolePermissions(admin, role), PROJECT_TO_TRUST_KEY);
  const people = (data ?? []) as { id: string; full_name: string | null; role: string }[];
  const pick = (r: string) => people.filter(p => p.role === r).map(p => ({ id: p.id, name: p.full_name ?? '—' }));

  return (
    <div className="main-inner">
      <QuickProjectForm from="dashboard" canSendToTrust={canSendToTrust} required={required} currentUserId={user.id}
        tlinesPms={pick('tlines_pm')} trustlinesPms={pick('trustlines_pm')} />
    </div>
  );
}
