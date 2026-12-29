import { describe, expect, it } from 'vitest';
import { toTrustItemPatch, trustFailure, syncedFields } from '@/lib/trust/writeBack';

describe('Trust write-back', () => {
  it('maps T-ERP columns to Trust fields and drops what Trust does not have', () => {
    expect(toTrustItemPatch({ pf_sign_status: 'SIGNED', container_no: null, std: null, assigned_to: 'x', pf_usd: 12.5 }, 'project'))
      .toEqual({ pfSignStatus: 'SIGNED', containerNo: '', std: null, pfUsd: 12.5 });
  });
  it('keeps PO / USD off Missing & Extra rows and a typed PF code to Direct Orders', () => {
    expect(toTrustItemPatch({ po_usd: 5, pf_code: 'A-1' }, 'missing_extra')).toEqual({});
    expect(toTrustItemPatch({ po_usd: 5, pf_code: 'A-1' }, 'direct_order')).toEqual({ poUsd: 5, pfCode: 'A-1' });
  });
  it('sends cleared price notes as an empty object and payment fields by their Trust names', () => {
    expect(toTrustItemPatch({ price_notes: null, paid_usd1: 100, paid_usd1_date: '2026-12-01', quick_book: null }, 'project'))
      .toEqual({ priceNotes: {}, paidUsd1: 100, paidUsd1Date: '2026-12-01', quickBook: '' });
  });
  it('reports failures only', () => {
    expect(trustFailure({ skipped: true })).toBeNull();
    expect(trustFailure({ ok: true, data: {} })).toBeNull();
    expect(trustFailure({ ok: false, status: 502, error: 'x' })).toEqual({ status: 502, error: 'x' });
  });
  it('takes Trust\'s PF code and dates from its answer', () => {
    const f = syncedFields({ ok: true, data: { id: 't1', pfCode: 'P-1', status: 'ORDERED', std: '2026-12-01T00:00:00.000Z', etd: null } });
    expect(f).toMatchObject({ pf_code: 'P-1', status: 'ORDERED', std: '2026-12-01', etd: null });
    expect(syncedFields({ skipped: true })).toEqual({});
  });
});
