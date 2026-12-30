import { describe, expect, it } from 'vitest';
import { computeSupplierTotals, isEmptyVendor, ruleFraction, type TotalItem, type TotalVendor } from '@/lib/suppliers/supplierTotal';
import { supplierTotalWorkbook } from '@/lib/excel/supplierTotalExcel';

const V = (id: string, code: string | null, name = id): TotalVendor => ({ id, code, name, active: true });
let n = 0;
const item = (over: Partial<TotalItem>): TotalItem => ({
  id: `i${++n}`, source: 'P', vendorId: 'a', ref: '100', projectId: 'p1', pfCode: 'PF', status: 'ORDERED', pfSignStatus: 'NOT_SIGNED',
  paymentRule: null, pfUsd: 0, pfTl: 0, invoice: 0, invoiceTl: 0, paidUsd1: 0, paidUsd2: 0, paidTl1: 0, paidTl2: 0, ...over,
});
const one = (it: Partial<TotalItem>) => computeSupplierTotals([V('a', 'AAA')], [item(it)]);

describe('supplier total', () => {
  it('puts YSM first, then by code', () => {
    const r = computeSupplierTotals([V('c', 'ZED'), V('b', 'ABC'), V('y', 'YSM'), V('n', null, 'No code')], []);
    expect(r.vendors.map(v => v.code)).toEqual(['YSM', 'ABC', 'ZED', null]);
  });

  it('a vendor without items is empty', () => {
    expect(isEmptyVendor(computeSupplierTotals([V('a', 'A')], []).vendors[0])).toBe(true);
  });

  it('unsigned: price − paid goes to future', () => {
    const t = one({ pfUsd: 1000, paidUsd1: 100 }).grand;
    expect([t.remainingUsd, t.futureUsd]).toEqual([0, 900]);
  });

  it('signed + received: price − paid is due now', () => {
    const t = one({ pfSignStatus: 'SIGNED', status: 'RECEIVED', pfUsd: 1000, paidUsd1: 100 }).grand;
    expect([t.remainingUsd, t.futureUsd]).toEqual([900, 0]);
  });

  it('signed + waiting payment, rule 30, price 1000, paid 100 → 200 now, 700 later', () => {
    const t = one({ pfSignStatus: 'SIGNED', status: 'WAITING_PAYMENT', paymentRule: '30', pfUsd: 1000, paidUsd1: 100 }).grand;
    expect([t.remainingUsd, t.futureUsd]).toEqual([200, 700]);
  });

  it('the invoice replaces the PF price', () => {
    expect(one({ pfUsd: 1000, invoice: 900, pfTl: 50, invoiceTl: 40 }).grand.productionUsd).toBe(900);
    expect(one({ pfUsd: 1000, invoice: 900, pfTl: 50, invoiceTl: 40 }).grand.productionTl).toBe(40);
  });

  it('overpaid: listed, and the overpayment stays negative', () => {
    const r = one({ pfSignStatus: 'SIGNED', status: 'RECEIVED', pfUsd: 100, paidUsd1: 80, paidUsd2: 50 });
    expect(r.grand.remainingUsd).toBe(-30);
    expect(r.issues).toMatchObject([{ kind: 'OVERPAID', currency: 'USD', price: 100, paid: 130 }]);
  });

  it('paid in TL with no TL price', () => {
    const r = one({ pfUsd: 100, paidTl1: 500 });
    expect(r.issues).toMatchObject([{ kind: 'PAID_WITHOUT_PRICE', currency: 'TL' }]);
  });

  it('reads the first number of a payment rule; none → 0 and listed', () => {
    expect(ruleFraction('Advance 30%')).toBe(0.3);
    expect(ruleFraction('%40')).toBe(0.4);
    expect(ruleFraction('')).toBe(0);
    expect(ruleFraction('on delivery')).toBeNull();
    const r = one({ pfSignStatus: 'SIGNED', status: 'WAITING_PAYMENT', paymentRule: 'on delivery', pfUsd: 1000 });
    expect([r.grand.remainingUsd, r.grand.futureUsd]).toEqual([0, 1000]);
    expect(r.issues).toMatchObject([{ kind: 'RULE_UNREADABLE', rule: 'on delivery' }]);
  });

  it('price = paid + remaining + future, per source, totals add up', () => {
    const r = computeSupplierTotals([V('a', 'AAA'), V('b', 'BBB')], [
      item({ source: 'P', pfUsd: 100, paidUsd1: 10 }),
      item({ source: 'DO', vendorId: 'a', pfSignStatus: 'SIGNED', status: 'WAITING_PAYMENT', paymentRule: '50%', pfUsd: 200, paidUsd1: 150 }),
      item({ source: 'ST', vendorId: 'b', pfSignStatus: 'SIGNED', status: 'SENT', pfTl: 300, paidTl1: 100 }),
    ]);
    const a = r.vendors.find(v => v.id === 'a')!;
    expect(Object.keys(a.rows).sort()).toEqual(['DO', 'P']);
    for (const m of [a.rows.P!, a.rows.DO!, r.grand]) {
      expect(m.paidUsd + m.remainingUsd + m.futureUsd).toBeCloseTo(m.productionUsd);
      expect(m.paidTl + m.remainingTl + m.futureTl).toBeCloseTo(m.productionTl);
    }
    expect(r.vendors.find(v => v.id === 'b')!.rows.ST!.remainingTl).toBe(200);
    expect(r.grand.productionUsd).toBe(300);
  });

  it('builds the Excel with the totals and the check sheet', () => {
    const r = one({ pfSignStatus: 'SIGNED', status: 'RECEIVED', pfUsd: 100, paidUsd1: 130 });
    const wb = supplierTotalWorkbook(r, false);
    expect(wb.worksheets.map(w => w.name)).toEqual(['Supplier Total', 'Check']);
    const ws = wb.getWorksheet('Supplier Total')!;
    const grand = ws.getRow(ws.rowCount);
    expect(grand.getCell(1).value).toBe('GRAND TOTAL');
    expect(grand.getCell(2).value).toBe(100);
    expect(grand.getCell(8).value).toBe(-30);
    expect(wb.getWorksheet('Check')!.getRow(2).getCell(1).value).toBe('Paid more than price');
  });
});
