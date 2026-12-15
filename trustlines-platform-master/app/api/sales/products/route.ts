import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/permissions/requireApi';
import { logAudit } from '@/lib/audit/log';
import { SALES_HANDOFF_ROLES } from '@/lib/sales/roles';
import { PRODUCT_COLS, parseProduct } from '@/lib/sales/products';
import { canManageProducts, productsDbFail, productsNotReady } from '@/lib/sales/productsServer';

// Standard products (migration 173) — the list "Make an estimate" picks from.
// GET: the Sales roles that make estimates (active products; ?all=1 adds removed ones for managers).
// POST: Roles page → "Manage standard products" — { product } or { products: [...] } for a bulk load.

export async function GET(req: NextRequest) {
  const { user, admin, deny } = await requireRole(SALES_HANDOFF_ROLES);
  if (deny) return deny;
  const canManage = await canManageProducts(admin, user.id);
  const all = canManage && req.nextUrl.searchParams.get('all') === '1';

  let q = admin.from('sales_products').select(PRODUCT_COLS);
  if (!all) q = q.eq('is_active', true);
  const { data, error } = await q.order('category', { ascending: true, nullsFirst: false }).order('sort_order').order('name').limit(2000);
  if (error) {
    if (productsNotReady(error)) return NextResponse.json({ notReady: true, products: [], canManage });
    return productsDbFail('load the products', error);
  }
  return NextResponse.json({ products: data ?? [], canManage });
}

export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireRole(SALES_HANDOFF_ROLES);
  if (deny) return deny;
  if (!(await canManageProducts(admin, user.id))) return NextResponse.json({ error: 'Only people with “Manage standard products” can change the list' }, { status: 403 });

  const body = await req.json().catch(() => ({})) as { product?: unknown; products?: unknown[] };
  const raw = Array.isArray(body.products) ? body.products : body.product ? [body.product] : [];
  if (!raw.length) return NextResponse.json({ error: 'Nothing to add' }, { status: 400 });
  if (raw.length > 500) return NextResponse.json({ error: 'At most 500 products at a time' }, { status: 400 });

  const rows = [];
  for (const [i, r] of raw.entries()) {
    const p = parseProduct(r);
    if ('error' in p) return NextResponse.json({ error: raw.length > 1 ? `Product ${i + 1}: ${p.error}` : p.error }, { status: 400 });
    rows.push({ ...p.value, created_by: user.id, updated_by: user.id });
  }
  const { data, error } = await admin.from('sales_products').insert(rows).select(PRODUCT_COLS);
  if (error) return productsDbFail('add the products', error);
  await logAudit({ actorId: user.id, action: 'sales_product.created', resource: 'sales_products', newValue: { count: rows.length, names: rows.slice(0, 20).map(r => r.name) } });
  return NextResponse.json({ products: data ?? [] }, { status: 201 });
}
