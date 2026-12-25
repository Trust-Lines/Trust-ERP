import { redirect } from 'next/navigation';
import { getVerifiedUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { PROJECT_OPEN_KEY } from '@/lib/projects/quickOpenShared';
import { QuickProjectForm } from '@/components/platform/projects/QuickProjectForm';
import { loadRequiredFields } from '@/lib/settings/projectRequired';

// Projects → New project (short form). Who may open it: Roles page → "Open new projects".
export default async function QuickProjectPage() {
  await requirePage(PROJECT_OPEN_KEY);
  const user = await getVerifiedUser();
  if (!user) redirect('/login');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const [{ data }, required] = await Promise.all([
    admin.from('profiles').select('id, full_name, role').in('role', ['tlines_pm', 'trustlines_pm']).eq('is_active', true).order('full_name'),
    loadRequiredFields(admin),
  ]);
  const people = (data ?? []) as { id: string; full_name: string | null; role: string }[];
  const pick = (role: string) => people.filter(p => p.role === role).map(p => ({ id: p.id, name: p.full_name ?? '—' }));

  return (
    <div className="main-inner">
      <QuickProjectForm required={required} currentUserId={user.id} tlinesPms={pick('tlines_pm')} trustlinesPms={pick('trustlines_pm')} />
    </div>
  );
}
