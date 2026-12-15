import { describe, expect, it } from 'vitest';
import { filterProducts, parseProduct, productLine } from '@/lib/sales/products';
import { pageAllowed } from '@/lib/permissions/catalog';

describe('standard products', () => {
  it('parses a product and rejects a bad one', () => {
    const ok = parseProduct({ name: ' Checkout counter ', code: 'CC-1', unit_price: '1250.555', currency: 'USD', unit: 'pcs' });
    expect(ok).toEqual({ value: expect.objectContaining({ name: 'Checkout counter', code: 'CC-1', unit_price: 1250.56, currency: 'USD', unit: 'pcs' }) });
    expect(parseProduct({ name: '' })).toHaveProperty('error');
    expect(parseProduct({ name: 'x', unit_price: -1 })).toHaveProperty('error');
    expect(parseProduct({ name: 'x', currency: 'JPY' })).toHaveProperty('error');
  });

  it('PATCH only checks the fields sent', () => {
    expect(parseProduct({ unit_price: 10 }, true)).toEqual({ value: { unit_price: 10 } });
  });

  it('turns a product into an estimate line', () => {
    expect(productLine({ name: 'Shelf', code: 'SH-2', unit: 'm', unit_price: 80 })).toEqual({ description: 'Shelf (SH-2)', quantity: 1, unit: 'm', unit_price: 80 });
    expect(productLine({ name: 'Shelf', code: null, unit: null, unit_price: 80 }, 3).description).toBe('Shelf');
  });

  it('filters by every word and by category', () => {
    const list = [
      { name: 'Wall shelf oak', code: 'W1', category: 'Shelving', description: null },
      { name: 'Counter', code: 'C1', category: 'Millwork', description: 'oak top' },
    ];
    expect(filterProducts(list, 'oak', null)).toHaveLength(2);
    expect(filterProducts(list, 'oak shelf', null).map(p => p.code)).toEqual(['W1']);
    expect(filterProducts(list, '', 'Millwork').map(p => p.code)).toEqual(['C1']);
  });

  it('managers can manage products until the Roles page says otherwise', () => {
    expect(pageAllowed('sales_marketing_manager', {}, 'edit.sales_products')).toBe(true);
    expect(pageAllowed('sales_rep', {}, 'edit.sales_products')).toBe(false);
    expect(pageAllowed('sales_rep', { 'edit.sales_products': true }, 'edit.sales_products')).toBe(true);
    expect(pageAllowed('tlines_pm', {}, 'edit.sales_products')).toBe(false);
  });
});
