import { describe, expect, it } from 'vitest';
import { rowsForCard, sentEarlyIds } from '@/lib/board/partialShip';
import type { TrustItem } from '@/lib/trust/board';

const item = (key: string, sentEarly = false): TrustItem => ({ type: 'MILLWORK', status: null, pfCode: null, containerNo: null, containerDate: null, key, sentEarly });
const rows = [
  { id: 'r1', type: 'Millwork', pfCode: null, rowKey: 't:a' },
  { id: 'r2', type: 'Millwork', pfCode: null, rowKey: 't:b' },
  { id: 'r3', type: 'Millwork', pfCode: null, rowKey: 't:c' },
];

describe('partial shipment rows by key (PF-blind viewers)', () => {
  it('the rest card marks the sent rows by token even when the type is split', () => {
    expect([...sentEarlyIds(rows, [item('t:a', true), item('t:b'), item('t:c', true)])]).toEqual(['r1', 'r3']);
  });
  it('the part card shows only its own rows by token', () => {
    const partial = { role: 'part' } as never;
    expect(rowsForCard(rows, partial, [item('t:b')]).map(r => r.id)).toEqual(['r2']);
  });
  it('no matching keys: falls back to the old PF / type rule', () => {
    expect(sentEarlyIds(rows.map(r => ({ ...r, rowKey: undefined })), [item('x', true), item('y')]).size).toBe(0);
  });
});
