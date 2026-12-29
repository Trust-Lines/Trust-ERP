import { describe, it, expect } from 'vitest';
import {
  REPORT_TEMPLATES, collectRows, paymentFor, summarize, supplierBlocks, available, totalText, type ReportEntry, type ReportFilters,
} from '@/lib/production/reports';

const e = (over: Partial<ReportEntry>): ReportEntry => ({
  source: 'P', projectNo: '383', projectId: 'p383', half: 'UNASSIGNED', type: 'Shelving', pfCode: null, orderType: null,
  status: 'ORDERED', std: '2026-11-19', supplier: 'MAD - MADOSAN', pfUsd: 0, pfTl: 0, invoice: 0, invoiceTl: 0,
  paidUsd1: 0, paidUsd2: 0, paidTl1: 0, paidTl2: 0, ...over,
});
const F = (over: Partial<ReportFilters> = {}): ReportFilters => ({
  templates: ['in_production'], statuses: [], sources: ['P', 'ME', 'DO'], types: [], halves: [], suppliers: [], groupMode: 'project', payment: '', ...over,
});
const ordered = REPORT_TEMPLATES.find(t => t.key === 'in_production')!;
const onHold = REPORT_TEMPLATES.find(t => t.key === 'on_hold')!;

describe('production reports', () => {
  it('keeps rows without a PF code and drops rows without a type', () => {
    const rows = collectRows([e({}), e({ pfCode: 'MAD-443-S01', projectNo: '443' }), e({ type: null }), e({ type: 'Unknown' })], ordered, F());
    expect(rows.map(r => r.pfCode)).toEqual(['', 'MAD-443-S01']);
  });

  it('filters by supplier, source, half and type', () => {
    const all = [e({}), e({ supplier: 'YSM - YAŞAMPLUS' }), e({ source: 'ME' }), e({ half: '2027:FIRST_HALF' }), e({ type: 'Millwork' })];
    expect(collectRows(all, ordered, F({ suppliers: ['YSM - YAŞAMPLUS'] }))).toHaveLength(1);
    expect(collectRows(all, ordered, F({ sources: ['ME'] }))).toHaveLength(1);
    expect(collectRows(all, ordered, F({ halves: ['2027:FIRST_HALF'] }))).toHaveLength(1);
    expect(collectRows(all, ordered, F({ types: ['Millwork'] }))).toHaveLength(1);
  });

  it('narrows a mixed-status report only when it is the single one picked', () => {
    const rows = [e({ status: 'HOLD_T' }), e({ status: 'HOLD_PM' })];
    expect(collectRows(rows, onHold, F({ templates: ['on_hold'], statuses: ['HOLD_T'] }))).toHaveLength(1);
    expect(collectRows(rows, onHold, F({ templates: ['on_hold', 'to_order'], statuses: ['HOLD_T'] }))).toHaveLength(2);
  });

  it('pays against the invoice when there is one, else the PF price', () => {
    expect(paymentFor(e({ pfUsd: 1000, invoice: 800, paidUsd1: 800 }))).toMatchObject({ fullyPaid: true, text: '$800.00' });
    expect(paymentFor(e({ pfTl: 9000, paidTl1: 4000 }))).toMatchObject({ fullyPaid: false, text: '₺5,000.00', remTl: 5000 });
    expect(paymentFor(e({}))).toMatchObject({ hasPrice: false, text: '-' });
  });

  it('paid / unpaid filter applies in supplier mode', () => {
    const rows = [e({ pfUsd: 100, paidUsd1: 100 }), e({ pfUsd: 100 }), e({})];
    expect(collectRows(rows, ordered, F({ groupMode: 'supplier', payment: 'paid' }))).toHaveLength(1);
    expect(collectRows(rows, ordered, F({ groupMode: 'supplier', payment: 'unpaid' }))).toHaveLength(1);
  });

  it('groups, totals and splits by supplier with "no supplier" last', () => {
    const rows = collectRows([e({ pfUsd: 10 }), e({ supplier: '—', pfTl: 5 }), e({ supplier: 'ABC - A', projectNo: '12', pfUsd: 2 })], ordered, F());
    const r = summarize(ordered, rows, 'project', []);
    expect(r.byProject.map(p => p.projectNo)).toEqual(['12', '383']);
    expect(totalText(r.totals.priceUsd, r.totals.priceTl)).toBe('$12.00  ·  ₺5.00');
    expect(supplierBlocks([r], []).map(b => b.supplier)).toEqual(['ABC - A', 'MAD - MADOSAN', '—']);
  });

  it('PF Group view only counts rows in a group', () => {
    const rows = collectRows([e({ pfUsd: 10 }), e({ projectId: 'other', projectNo: '9', pfUsd: 5 })], ordered, F({ groupMode: 'group' }));
    const r = summarize(ordered, rows, 'group', [{ id: 'g', number: 1, members: [{ rank: 1, projectId: 'p383', projectCode: '383', type: 'Shelving' }] }]);
    expect(r.shownRowCount).toBe(1);
    expect(r.totals.priceUsd).toBe(10);
  });

  it('offers only types and suppliers of the picked reports', () => {
    const a = available([e({}), e({ status: 'SENT', type: 'Image', supplier: 'X - Y' })], { templates: ['in_production'], sources: ['P'] });
    expect(a.types).toEqual(['Shelving']);
    expect(a.suppliers).toEqual(['MAD - MADOSAN']);
  });
});
