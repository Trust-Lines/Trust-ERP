import { pageAllowed, type PermMap } from '@/lib/permissions/catalog';
import { getRolePermissions } from '@/lib/permissions/server';
import { loadRoleAndFlag, withDashboardOnly } from '@/lib/permissions/dashboardOnly';
import { seesAllProjects } from '@/lib/permissions/ownProjects';

/** Roles page → Editing rights: who sets a dashboard card's Trust PM / T-Lines PM. */
export const BOARD_ASSIGN_KEY = 'edit.board_assign';

/**
 * May set the Trust PM / T-Lines PM on dashboard cards: roles with "Assign dashboard cards" on the
 * Roles page (general manager, ops manager and sales & marketing manager until set separately), or
 * a person marked Coordinator on Team (profiles.sees_all_projects). A "Dashboard only" person never.
 */
export function boardAssignAllowed(role: string | null | undefined, perms: PermMap | null | undefined, coordinator: boolean): boolean {
  if (pageAllowed(role, perms, BOARD_ASSIGN_KEY)) return true;
  if (perms?.dashboard_only === true) return false;
  return coordinator;
}

/** Same rule for an API route, from the signed-in person's id. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function canAssignBoard(admin: any, userId: string): Promise<boolean> {
  const { role, dashboardOnly } = await loadRoleAndFlag(admin, userId);
  if (!role) return false;
  const perms = withDashboardOnly(await getRolePermissions(admin, role), dashboardOnly);
  return boardAssignAllowed(role, perms, await seesAllProjects(userId));
}
