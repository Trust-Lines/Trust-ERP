import { describe, expect, it } from 'vitest';
import { rowsForCard, sentEarlyIds } from '@/lib/board/partialShip';
import type { TrustItem } from '@/lib/trust/board';

const it_ = (type: string, pfCode: string | null, sentEarly = false): TrustItem =>
  ({ type, pfCode, status: null, containerNo: null, containerDate: null, ...(sentEarly ? { sentEarly } : {}) });

describe('partial shipment: the rest card keeps the rows that left', () => {
  const rows = [
    { id: 'r1', type: 'SHELVING', pfCode: 'PF-1' },
    { id: 'r2', type: 'SHELVING', pfCode: 'PF-2' },
    { id: 'r3', type: 'CEILING', pfCode: 'PF-3' },
  ];
  const cardItems = [it_('SHELVING', 'PF-1', true), it_('SHELVING', 'PF-2'), it_('CEILING', 'PF-3')];
  const rest = { role: 'rest' as const, shipmentId: 's', shippedOn: '2026-12-01', arrivedOn: null, twinId: 's' };

  it('lists every row on the rest card', () => {
    expect(rowsForCard(rows, rest, cardItems).map(r => r.id)).toEqual(['r1', 'r2', 'r3']);
  });
  it('marks the rows that left by PF code', () => {
    expect([...sentEarlyIds(rows, cardItems)]).toEqual(['r1']);
  });
  it('without PF codes (T-Lines side): only a type whose rows all left', () => {
    const blind = rows.map(r => ({ ...r, pfCode: null }));
    const items = [it_('SHELVING', null, true), it_('SHELVING', null), it_('CEILING', null, true)];
    expect([...sentEarlyIds(blind, items)]).toEqual(['r3']);
  });
  it('nothing sent: nothing marked', () => {
    expect(sentEarlyIds(rows, [it_('SHELVING', 'PF-1')]).size).toBe(0);
  });
});
