import { describe, expect, it } from 'vitest';
import { itemFromRow, itemPatchToColumns, joinDims, partFromRow, partPatchToColumns, splitDims } from '@/lib/trustStock/model';
import { sameRecord, stockItemRow, stockProductRow } from '@/lib/trust/stockSync';
import { partStatus, remainingPct, reorderPcs, toOrder } from '@/components/platform/trust-stock/store';

describe('trust stock import', () => {
  it('maps a Trust stock line to T-ERP columns', () => {
    const r = stockItemRow({
      type: 'MILLWORK', pfCode: 'KYA-STOCK-TR-02-M01', pfSignStatus: 'SIGNED', status: 'SENT', pfUsd: '39000', paidUsd1: '19500',
      paymentRule: '50', std: '2026-10-23T07:36:13.244Z', rtd: '2026-10-23T08:56:44.788Z', vendor: { code: 'KYA', name: 'KAYA TEKNIK' },
    }, 'g1', 's1');
    expect(r).toMatchObject({ group_id: 'g1', type: 'Millwork', vendor_id: 's1', vendor_label: 'KYA - KAYA TEKNIK', pf_usd: 39000, paid_usd1: 19500, std: '2026-10-23', rtd: '2026-10-23', payment_rule: '50' });
  });
  it('maps a product and keeps a null received as not verified', () => {
    const r = stockProductRow({ itemCode: 'FA 40', description: 'CABINET', quantity: 100, received: null, target: null, reorderPct: 30 }, 'i1', 2);
    expect(r).toMatchObject({ item_id: 'i1', item_code: 'FA 40', quantity: 100, received_quantity: null, target_quantity: null, reorder_pct: 30, sort_order: 2 });
  });
  it('compares Trust records whatever the key order', () => {
    expect(sameRecord({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 })).toBe(true);
    expect(sameRecord({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe('trust stock page model', () => {
  it('shows a line with spaced PF sign labels and RTD as RTO', () => {
    const i = itemFromRow({ id: 'x', pf_sign_status: 'WAITING_T_TO_SIGN', rtd: '2026-10-23', pf_usd: '39000', paid_usd1: '19500', payment_rule: '50' });
    expect(i).toMatchObject({ pfSign: 'WAITING T TO SIGN', rto: '2026-10-23', pfUsd: 39000, paid1Usd: 19500, paymentRule: 50 });
  });
  it('turns page edits into columns and refuses bad input', () => {
    expect(itemPatchToColumns({ pfSign: 'READY TO SIGN', rto: '2026-12-30', pfUsd: '12.345', orderNo: '' })).toEqual({ update: { pf_sign_status: 'READY_TO_SIGN', rtd: '2026-12-30', pf_usd: 12.35, order_no: null } });
    expect(itemPatchToColumns({ std: '30/12/2026' })).toEqual({ error: 'Dates must be YYYY-MM-DD' });
    expect(partPatchToColumns({ itemCode: ' ' })).toEqual({ error: 'Item code is required' });
    expect(partPatchToColumns({ reorderAt: 120 })).toEqual({ error: 'Reorder % must be 0–100' });
  });
  it('splits and joins dimensions', () => {
    expect(splitDims('D=32.5" W=40" H=32.75"')).toEqual({ depth: '32.5"', width: '40"', height: '32.75"' });
    expect(joinDims({ depth: '32.5"', width: '', height: '10"' })).toBe('D=32.5" H=10"');
  });
  it('works stock figures out like the Trust System (FA 40: 100 received, 78 taken, reorder at 30%)', () => {
    const usages = [{ kind: 'TAKEN', quantity: 70, project_no: '409', project_name: 'AL BURAK' }, { kind: 'TAKEN', quantity: 8, project_no: '341', project_name: "TEDDY'S" }];
    const p = partFromRow({ id: 'p', item_code: 'FA 40', quantity: 100, received_quantity: 100, target_quantity: 100, reorder_pct: 30 }, usages);
    expect(p).toMatchObject({ taken: 78, usedIn: ['409 AL BURAK', "341 TEDDY'S"] });
    expect(remainingPct(p)).toBe(22);
    expect(reorderPcs(p)).toBe(30);
    expect(partStatus(p)).toBe('reorder');
    expect(toOrder(p)).toBe(78);
    expect(partStatus({ ...p, received: null })).toBe('pending');
    expect(partFromRow({ id: 'q', item_code: 'X', quantity: 5, received_quantity: null, target_quantity: null, reorder_pct: null }, []).reorderAt).toBe(25);
  });
});

describe('Trust Stock on the Production Board table', () => {
  it('takes the board\'s snake_case saves and refuses bad values', async () => {
    const { boardPatchToColumns } = await import('@/lib/trustStock/model');
    expect(boardPatchToColumns({ pf_code: ' pf-1 ', paid_usd1: '12.345', status: 'in production', std: '2026-12-30' }))
      .toEqual({ update: { pf_code: 'PF-1', paid_usd1: 12.35, status: 'IN_PRODUCTION', std: '2026-12-30' } });
    expect(boardPatchToColumns({ std: '30/12/2026' })).toEqual({ error: 'Dates must be YYYY-MM-DD' });
    expect(boardPatchToColumns({ vendor_id: 'x' })).toEqual({ error: 'Invalid vendor' });
    expect(boardPatchToColumns({ project_id: 'nope' })).toEqual({ update: {} });
  });
  it('shows each stock batch as a project, naturally sorted', async () => {
    const { boardItemFromRow, stockSections } = await import('@/lib/trustStock/model');
    const it = boardItemFromRow({ id: 'i1', group_id: 'g2', type: 'Fabric', vendor_label: 'V1 - Vendor One', status: 'ORDERED' }, null);
    expect(it.vendor).toEqual({ code: 'V1', name: 'Vendor One' });
    const [sec] = stockSections([{ id: 'g2', code: 'TR-10', name: null }, { id: 'g1', code: 'TR-2', name: null }], [it]);
    expect(sec.projects.map(p => p.projectNo)).toEqual(['TR-2', 'TR-10']);
    expect(sec.projects[1].items).toHaveLength(1);
  });
});

describe('Trust Stock switches (GM 2026-12-30)', () => {
  it('defaults: GM and ops manager everything; a page-only role edits and sees prices but cannot delete', async () => {
    const { stockCan } = await import('@/lib/trustStock/guard');
    expect(stockCan('general_manager', {})).toEqual({ prices: true, edit: true, delete: true });
    expect(stockCan('ops_manager', { 'page.management': true })).toEqual({ prices: true, edit: true, delete: true });
    expect(stockCan('supply', { 'page.management': true })).toEqual({ prices: true, edit: true, delete: false });
    expect(stockCan('supply', { 'page.management': true, 'stock.view_prices': false })).toMatchObject({ prices: false });
  });
  it('takes every money field out for roles without prices', async () => {
    const { withoutPrices } = await import('@/lib/trustStock/model');
    const r = withoutPrices({ id: 'x', pf_code: 'PF', pf_usd: 10, paid_tl1: 5, paid_usd1_date: '2026-01-01', price_notes: { pfUsd: 'n' }, payment_rule: '50', not_ordered_tl: 3 });
    expect(r).toMatchObject({ id: 'x', pf_code: 'PF', pf_usd: null, paid_tl1: null, paid_usd1_date: null, price_notes: null, payment_rule: null, not_ordered_tl: null });
  });
});
