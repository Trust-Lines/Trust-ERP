import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/permissions/requireApi';
import { logAudit } from '@/lib/audit/log';
import { SALES_HANDOFF_ROLES } from '@/lib/sales/roles';
import { PRODUCT_COLS, parseProduct } from '@/lib/sales/products';
import { canManageProducts, productsDbFail } from '@/lib/sales/productsServer';

type Params = { params: Promise<{ id: string }> };

// One standard product. PATCH changes it (or { is_active } removes / restores it); there is no
// hard delete — estimates already made keep their own copy of the line anyway.
export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const { user, admin, deny } = await requireRole(SALES_HANDOFF_ROLES);
  if (deny) return deny;
  if (!(await canManageProducts(admin, user.id))) return NextResponse.json({ error: 'Only people with “Manage standard products” can change the list' }, { status: 403 });

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const p = parseProduct(body, true);
  if ('error' in p) return NextResponse.json({ error: p.error }, { status: 400 });
  const patch: Record<string, unknown> = { ...p.value, updated_by: user.id, updated_at: new Date().toISOString() };
  if (typeof body.is_active === 'boolean') patch.is_active = body.is_active;

  const { data: before } = await admin.from('sales_products').select(PRODUCT_COLS).eq('id', id).maybeSingle();
  if (!before) return NextResponse.json({ error: 'Product not found' }, { status: 404 });
  const { data, error } = await admin.from('sales_products').update(patch).eq('id', id).select(PRODUCT_COLS).single();
  if (error) return productsDbFail('save the product', error);
  await logAudit({ actorId: user.id, action: 'sales_product.updated', resource: `sales_product:${id}`, oldValue: before, newValue: data });
  return NextResponse.json({ product: data });
}
