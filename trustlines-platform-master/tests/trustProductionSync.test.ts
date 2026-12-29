import { describe, it, expect } from 'vitest';
import { rowsToWrite, codeSuffix, itemRow, isOlderStamp } from '@/lib/trust/productionSync';

const row = (trust_id: string, u: string, extra: Record<string, unknown> = {}) => ({
  trust_id, project_id: 'p1', case_id: null, deleted_at: null, vendor_id: 'v1', trust_raw: { updatedAt: u }, ...extra,
});
const have = (trust_id: string, u: string, extra: Record<string, unknown> = {}) =>
  [trust_id, { id: `id-${trust_id}`, trust_id, project_id: 'p1', case_id: null, deleted_at: null, vendor_id: 'v1', u, ...extra }] as const;

describe('trust production sync', () => {
  it('writes only new, changed, moved or archived rows', () => {
    const rows = [row('a', 't1'), row('b', 't2'), row('c', 't1'), row('d', 't1'), row('e', 't1')];
    const h = new Map([
      have('a', 't1'),                              // unchanged
      have('b', 't1'),                              // changed in Trust
      have('c', 't1', { project_id: 'p2' }),        // moved
      have('d', 't1', { deleted_at: '2026-01-01' }), // archived here, alive in Trust
    ]);
    const { updates, inserts } = rowsToWrite(rows, h, false);
    expect(updates.map(u => u.trust_id).sort()).toEqual(['b', 'c', 'd']);
    expect(updates.find(u => u.trust_id === 'b')!.id).toBe('id-b');
    expect(inserts.map(i => i.trust_id)).toEqual(['e']);
  });

  it('full rewrites every existing row', () => {
    const { updates } = rowsToWrite([row('a', 't1')], new Map([have('a', 't1')]), true);
    expect(updates).toHaveLength(1);
  });

  it('keeps the accounting fields and marks Trust-deleted rows', () => {
    const r = itemRow({ id: 'x', type: 'MILLWORK', paidUsd1: '120.5', invoiceNumber: 'INV-1', duePaid: true, deletedAt: '2026-12-01' }, 0,
      { project_id: 'p', case_id: null, source: 'project' }, () => null, '2026-12-28T00:00:00Z');
    expect(r.type).toBe('Millwork');
    expect(r.paid_usd1).toBe(120.5);
    expect(r.invoice_number).toBe('INV-1');
    expect(r.due_paid).toBe(true);
    expect(r.deleted_at).toBe('2026-12-28T00:00:00Z');
  });

  it('strips the service line and region from a code', () => {
    expect(codeSuffix('STNW 408 Market')).toBe('408 MARKET');
    expect(codeSuffix('STNE 440')).toBe('440');
  });
});

describe('stale Trust copies', () => {
  it('never writes a copy older than the one T-ERP holds', () => {
    const h = new Map([have('a', '2026-12-29T18:52:26.000Z'), have('b', '2026-12-29T18:52:20.000Z')]);
    const { updates } = rowsToWrite([row('a', '2026-12-29T18:52:20.000Z'), row('b', '2026-12-29T18:52:26.000Z')], h, true);
    expect(updates.map(u => u.trust_id)).toEqual(['b']);
  });
  it('treats unparseable stamps as not older', () => {
    expect(isOlderStamp('t1', 't2')).toBe(false);
    expect(isOlderStamp(null, '2026-12-29T00:00:00Z')).toBe(false);
    expect(isOlderStamp('2026-12-28T00:00:00Z', '2026-12-29T00:00:00Z')).toBe(true);
  });
});
