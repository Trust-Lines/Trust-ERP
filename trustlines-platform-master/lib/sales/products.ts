import { CURRENCIES, type LineItem } from '@/lib/sales/documents';

// Standard products (migration 173): the list a salesperson picks from on "Make an estimate".

/** Roles page → Editing rights: who adds / changes / removes standard products. */
export const SALES_PRODUCTS_KEY = 'edit.sales_products';

export interface SalesProduct {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  category: string | null;
  unit: string | null;
  unit_price: number;
  currency: string;
  is_active: boolean;
  sort_order: number;
}

export const PRODUCT_COLS = 'id, code, name, description, category, unit, unit_price, currency, is_active, sort_order';

export interface ProductInput {
  code: string | null; name: string; description: string | null; category: string | null;
  unit: string | null; unit_price: number; currency: string; sort_order: number;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/** One product from a form / bulk list. `partial` (PATCH) only checks the fields that were sent. */
export function parseProduct(raw: unknown, partial = false): { value: Partial<ProductInput> } | { error: string } {
  const b = (raw ?? {}) as Record<string, unknown>;
  const out: Partial<ProductInput> = {};
  const has = (k: string) => !partial || k in b;
  if (has('name')) {
    const name = str(b.name).slice(0, 200);
    if (!name) return { error: 'Give the product a name' };
    out.name = name;
  }
  if (has('code')) out.code = str(b.code).slice(0, 60) || null;
  if (has('description')) out.description = str(b.description).slice(0, 2000) || null;
  if (has('category')) out.category = str(b.category).slice(0, 80) || null;
  if (has('unit')) out.unit = str(b.unit).slice(0, 20) || null;
  if (has('unit_price')) {
    const p = b.unit_price === undefined || b.unit_price === null || b.unit_price === '' ? 0 : num(b.unit_price);
    if (!Number.isFinite(p) || p < 0 || p > 1_000_000_000) return { error: 'Price must be 0 or more' };
    out.unit_price = Math.round(p * 100) / 100;
  }
  if (has('currency')) {
    const c = str(b.currency) || 'USD';
    if (!(CURRENCIES as readonly string[]).includes(c)) return { error: 'Pick a currency' };
    out.currency = c;
  }
  if (has('sort_order')) {
    const s = b.sort_order === undefined || b.sort_order === null || b.sort_order === '' ? 0 : num(b.sort_order);
    out.sort_order = Number.isFinite(s) ? Math.trunc(s) : 0;
  }
  return { value: out };
}

/** The estimate line a picked product becomes. The name (and code) is what the customer reads. */
export function productLine(p: Pick<SalesProduct, 'code' | 'name' | 'unit' | 'unit_price'>, quantity = 1): LineItem {
  return {
    description: p.code ? `${p.name} (${p.code})` : p.name,
    quantity,
    unit: p.unit,
    unit_price: Number(p.unit_price) || 0,
  };
}

/** Products whose name, code, category or description contains every word of `q`. */
export function filterProducts<T extends Pick<SalesProduct, 'name' | 'code' | 'category' | 'description'>>(list: T[], q: string, category: string | null): T[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter(p => {
    if (category && (p.category ?? '') !== category) return false;
    if (!words.length) return true;
    const hay = [p.name, p.code, p.category, p.description].filter(Boolean).join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  });
}
