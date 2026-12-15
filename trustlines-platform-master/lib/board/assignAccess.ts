import { pageAllowed, type PermMap } from '@/lib/permissions/catalog';
import { getRolePermissions } from '@/lib/permissions/server';
import { loadRoleAndFlag, withDashboardOnly } from '@/lib/permissions/dashboardOnly';
import { seesAllProjects } from '@/lib/permissions/ownProjects';

/** Roles page → Editing rights: who sets a dashboard card's Trust PM / T-Lines PM. */
export const BOARD_ASSIGN_KEY = 'edit.board_assign';
/** Roles page → Editing rights: who sets the company of any dashboard card that has none. */
export const BOARD_COMPANY_KEY = 'edit.board_company';

/**
 * A dashboard right from the Roles page (`key`), or a person marked Coordinator on Team
 * (profiles.sees_all_projects) — never a "Dashboard only" person.
 */
export function boardRightAllowed(key: string, role: string | null | undefined, perms: PermMap | null | undefined, coordinator: boolean): boolean {
  if (pageAllowed(role, perms, key)) return true;
  if (perms?.dashboard_only === true) return false;
  return coordinator;
}

/**
 * May set the Trust PM / T-Lines PM on dashboard cards: roles with "Assign dashboard cards" on the
 * Roles page (general manager, ops manager and sales & marketing manager until set separately), or
 * a Coordinator.
 */
export function boardAssignAllowed(role: string | null | undefined, perms: PermMap | null | undefined, coordinator: boolean): boolean {
  return boardRightAllowed(BOARD_ASSIGN_KEY, role, perms, coordinator);
}

/** The same rule for an API route, from the signed-in person's id. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function canDoOnBoard(admin: any, userId: string, key: string): Promise<boolean> {
  const { role, dashboardOnly } = await loadRoleAndFlag(admin, userId);
  if (!role) return false;
  const perms = withDashboardOnly(await getRolePermissions(admin, role), dashboardOnly);
  return boardRightAllowed(key, role, perms, await seesAllProjects(userId));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const canAssignBoard = (admin: any, userId: string) => canDoOnBoard(admin, userId, BOARD_ASSIGN_KEY);
