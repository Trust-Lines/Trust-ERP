import { describe, expect, it } from 'vitest';
import { groupWonDeals, type WonDeal } from '@/lib/wonDeals/load';

const deal = (id: string, code: string | null, closedAt: string | null): WonDeal =>
  ({ id, title: id, brand: null, client: null, region: null, code, closedAt });

describe('groupWonDeals', () => {
  it('groups by project number, T series included, newest close first', () => {
    const { groups, noNumber } = groupWonDeals([
      deal('a', 'T1', '2024-12-17'), deal('b', 'T1', '2024-12-30'), deal('c', 'STSE507', '2025-03-01'), deal('d', null, null), deal('e', 'BID', null),
    ]);
    expect(groups.map(g => g.projectNo)).toEqual(['507', 'T1']);
    expect(groups[1].deals.map(d => d.id)).toEqual(['b', 'a']);
    expect(groups[1].closedAt).toBe('2024-12-30');
    expect(noNumber.map(d => d.id)).toEqual(['d', 'e']);
  });
});
