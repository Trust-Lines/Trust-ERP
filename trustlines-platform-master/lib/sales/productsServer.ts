import { NextResponse } from 'next/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { getRolePermissions } from '@/lib/permissions/server';
import { loadRoleAndFlag, withDashboardOnly } from '@/lib/permissions/dashboardOnly';
import { SALES_PRODUCTS_KEY } from '@/lib/sales/products';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Roles page → "Manage standard products" for the signed-in person. */
export async function canManageProducts(admin: any, userId: string): Promise<boolean> {
  const { role, dashboardOnly } = await loadRoleAndFlag(admin, userId);
  if (!role) return false;
  const perms = withDashboardOnly(await getRolePermissions(admin, role), dashboardOnly);
  return pageAllowed(role, perms, SALES_PRODUCTS_KEY);
}

export const productsNotReady = (e: { message: string; code?: string }) =>
  e.code === 'PGRST205' || e.code === '42P01' || /does not exist|schema cache/i.test(e.message);

export function productsDbFail(where: string, e: { message: string; code?: string }) {
  console.error(`[sales products] ${where}:`, e.message);
  if (productsNotReady(e)) return NextResponse.json({ error: 'Standard products aren’t set up yet (migration 173).' }, { status: 503 });
  if (e.code === '23505') return NextResponse.json({ error: 'Another product already uses this code' }, { status: 409 });
  return NextResponse.json({ error: `Could not ${where}` }, { status: 500 });
}
