import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { PROJECT_OPEN_KEY } from '@/lib/projects/quickOpenShared';
import { loadRequiredFields } from '@/lib/settings/projectRequired';
import { productionAccess } from '@/lib/production/access';
import { ProductionClient, type NewProjectSetup } from '@/components/platform/production/ProductionClient';

export const dynamic = 'force-dynamic';

// Operations / Production: the Production Board (T-ERP's own production tracker, with the Trust
// System's data copied in). The old embedded Trust System "Projects board" view was retired
// 2026-11-12; links that still carry ?view=tracker land here unchanged.
export default async function ProductionPage() {
  await requirePage('page.production');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  const role = (profile as { role: string } | null)?.role ?? null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const perms = await getRolePermissions(admin, role);
  // + Add Project opens T-ERP's own new-project form in a side panel (Roles page → "Open new projects"):
  // the next free number, Dropbox folders, one Project ID; the board seeds a row per type.
  let newProject: NewProjectSetup | undefined;
  if (pageAllowed(role, perms, PROJECT_OPEN_KEY)) {
    const [{ data }, required] = await Promise.all([
      admin.from('profiles').select('id, full_name, role').in('role', ['tlines_pm', 'trustlines_pm']).eq('is_active', true).order('full_name'),
      loadRequiredFields(admin),
    ]);
    const people = (data ?? []) as { id: string; full_name: string | null; role: string }[];
    const pick = (r: string) => people.filter(x => x.role === r).map(x => ({ id: x.id, name: x.full_name ?? '—' }));
    newProject = { required, currentUserId: user.id, tlinesPms: pick('tlines_pm'), trustlinesPms: pick('trustlines_pm') };
  }
  // Every part of the board has its own switch (Roles page → Production Board).
  return <ProductionClient access={productionAccess(role, perms)} newProject={newProject} />;
}
