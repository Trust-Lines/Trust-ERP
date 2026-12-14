import type { PermMap } from './catalog';

// "Dashboard only" people (migration 168, profiles.dashboard_only): an admin adds them to the
// system but they see nothing except the Dashboard. The flag rides on the permission map as
// DASHBOARD_ONLY_KEY, so pageAllowed() / permCan() refuse every other page key wherever the map
// is checked (menu, requirePage, requireApiPage, userCan). What they see on the Dashboard still
// follows their role.

export const DASHBOARD_ONLY_KEY = 'dashboard_only';
export const DASHBOARD_PAGE_KEY = 'page.dashboard';

/** Roles that can never be made dashboard-only (full authority; would lock the admins out). */
export const DASHBOARD_ONLY_EXEMPT: readonly string[] = ['general_manager', 'ops_manager'];

export function withDashboardOnly(perms: PermMap, dashboardOnly: boolean): PermMap {
  return dashboardOnly ? { ...perms, [DASHBOARD_ONLY_KEY]: true } : perms;
}

/** Page paths a dashboard-only person may open (API routes keep their own checks). */
export function dashboardOnlyPathAllowed(pathname: string): boolean {
  return pathname === '/dashboard' || pathname.startsWith('/dashboard/')
    || pathname.startsWith('/api/') || pathname.startsWith('/auth/');
}

/**
 * Role and dashboard-only flag of one profile. A database without migration 168 reads as
 * "not dashboard-only" (nobody can have been flagged there).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadRoleAndFlag(admin: any, userId: string): Promise<{ role: string | null; dashboardOnly: boolean }> {
  const res = await admin.from('profiles').select('role, dashboard_only').eq('id', userId).maybeSingle();
  if (!res.error) {
    const row = res.data as { role?: string; dashboard_only?: boolean } | null;
    return { role: row?.role ?? null, dashboardOnly: row?.dashboard_only === true };
  }
  const { data } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle();
  return { role: (data as { role?: string } | null)?.role ?? null, dashboardOnly: false };
}
