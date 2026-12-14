import { cache } from 'react';
import { redirect } from 'next/navigation';
import { getVerifiedUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRolePermissions } from './server';
import { pageAllowed } from './catalog';
import { loadRoleAndFlag, withDashboardOnly } from './dashboardOnly';

// One profile-role read per request, however many guards run in the same render.
// Also carries the person's "Dashboard only" flag (migration 168).
const profileOf = cache(async (userId: string) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return loadRoleAndFlag(createAdminClient() as any, userId);
});

async function permsOf(userId: string) {
  const { role, dashboardOnly } = await profileOf(userId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const perms = withDashboardOnly(await getRolePermissions(createAdminClient() as any, role), dashboardOnly);
  return { role, perms };
}

export async function requirePage(permKey: string): Promise<void> {
  const user = await getVerifiedUser();
  if (!user) redirect('/login');

  const { role, perms } = await permsOf(user.id);
  // pageAllowed: a page a role hasn't set yet follows its parent / old default (catalog.ts).
  if (!pageAllowed(role, perms, permKey)) redirect('/dashboard');
}

/** Which of these page keys the signed-in user may open (empty when signed out). */
export async function allowedPages(permKeys: string[]): Promise<Set<string>> {
  const user = await getVerifiedUser();
  if (!user) return new Set();
  const { role, perms } = await permsOf(user.id);
  return new Set(permKeys.filter(k => pageAllowed(role, perms, k)));
}
