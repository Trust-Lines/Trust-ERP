import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { AppShell } from '@/components/platform/shell/AppShell';
import { getRolePermissions } from '@/lib/permissions/server';
import { loadRoleAndFlag, withDashboardOnly } from '@/lib/permissions/dashboardOnly';
import { regionLogoByCode, shellLogo, MAIN_CREATIVITY_LOGO, DEFAULT_LOGO } from '@/lib/regionLogo';
import { Toaster } from 'sonner';
import type { UserRole } from '@/types/database';
import { getViewAs, getViewAsUser, VIEW_AS_ALLOWED } from '@/lib/viewAs';
import { getRealUser } from '@/lib/supabase/server';

export default async function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // Everything the shell needs, in two rounds of parallel reads (it used to be six reads one after
  // the other on every page): who the user is + flags + unread count + logo region, then the role's
  // permissions and the region's logo.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const adm = createAdminClient() as any;
  const [{ data: profileData }, flag, unreadRes, viewAs, regionRes] = await Promise.all([
    supabase.from('profiles').select('full_name, email, role').eq('id', user.id).single(),
    loadRoleAndFlag(adm, user.id),
    // Unread badge on the top-bar bell: head-only count (no rows transferred), scoped to the user by
    // the "own_notifications" RLS policy and the explicit user_id filter.
    supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false),
    // General Manager "view as role": the role read above is already the previewed one (lib/viewAs.ts).
    getViewAs(),
    adm.from('profiles').select('sales_region_id, pm_client_id').eq('id', user.id).single()
      .then((r: { data: { sales_region_id: string | null; pm_client_id: string | null } | null }) => r.data, () => null),
  ]);

  const profile = profileData as { full_name: string; email: string; role: UserRole } | null;

  const userName = profile?.full_name ?? user.email ?? 'User';
  const userEmail = profile?.email ?? user.email ?? '';
  const userRole = profile?.role ?? 'ops_manager';
  const notificationCount = unreadRes.count ?? 0;
  // "View as person": everything above is already that person (lib/viewAs.ts).
  const realUser = await getRealUser();
  const viewAsUser = realUser ? await getViewAsUser(realUser.id) : null;
  const viewAsState = {
    canViewAs: !!viewAs || !!viewAsUser || VIEW_AS_ALLOWED.includes(userRole),
    viewAs: viewAs?.role ?? null,
    viewAsUser: viewAsUser ? { id: viewAsUser.id, name: viewAsUser.fullName ?? viewAsUser.email ?? 'Someone', role: viewAsUser.role } : null,
  };

  const regionClientId = userRole === 'sales_marketing_manager' ? null : regionRes?.sales_region_id ?? regionRes?.pm_client_id ?? null;
  const [rolePerms, regionCode] = await Promise.all([
    getRolePermissions(adm, userRole),
    regionClientId
      ? adm.from('clients').select('code').eq('id', regionClientId).single()
        .then((r: { data: { code?: string } | null }) => r.data?.code, () => undefined)
      : Promise.resolve(undefined),
  ]);
  // "Dashboard only" people (migration 168): the menu shows the Dashboard and nothing else.
  const userPerms = withDashboardOnly(rolePerms, flag.dashboardOnly);
  const logoSrc = userRole === 'sales_marketing_manager' ? MAIN_CREATIVITY_LOGO
    : regionClientId ? regionLogoByCode(regionCode) : DEFAULT_LOGO;

  return (
    <>
      <AppShell
        userRole={userRole}
        userPerms={userPerms}
        userName={userName}
        userEmail={userEmail}
        logoSrc={shellLogo(logoSrc)}
        notificationCount={notificationCount}
        viewAs={viewAsState}
      >
        {children}
      </AppShell>
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: { fontFamily: 'var(--font-ui)', fontSize: '13px' },
        }}
      />
    </>
  );
}
