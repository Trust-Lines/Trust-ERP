import { describe, it, expect } from 'vitest';
import { typeStatusChips, FULL_SOLUTION, type TrustProject } from '@/lib/trust/board';

const proj = (items: { type: string; status: string }[]) => ({ items } as unknown as TrustProject);

describe('typeStatusChips — Full Solution', () => {
  it('collapses the four types when they share one status', () => {
    const p = proj(['SHELVING', 'MILLWORK', 'CEILING', 'IMAGE'].map(type => ({ type, status: 'SENT' })));
    expect(typeStatusChips(p)).toEqual([{ type: FULL_SOLUTION, statuses: ['SENT'] }]);
  });
  it('keeps the types apart when a status differs', () => {
    const p = proj([{ type: 'SHELVING', status: 'SENT' }, { type: 'MILLWORK', status: 'SENT' }, { type: 'CEILING', status: 'SENT' }, { type: 'IMAGE', status: 'ORDERED' }]);
    expect(typeStatusChips(p)).toHaveLength(4);
  });
  it('keeps the types apart when one of the four is missing', () => {
    const p = proj(['SHELVING', 'MILLWORK', 'CEILING'].map(type => ({ type, status: 'SENT' })));
    expect(typeStatusChips(p)).toHaveLength(3);
  });
});

import { allTypesOnHold } from '@/lib/trust/board';

describe('allTypesOnHold — a project is On Hold only when every type is', () => {
  it('is not on hold when one type of several is held', () => {
    expect(allTypesOnHold([{ type: 'IMAGE', status: 'HOLD_T' }, { type: 'MILLWORK', status: 'ORDERED' }])).toBe(false);
  });
  it('is on hold when every type is held', () => {
    expect(allTypesOnHold([{ type: 'IMAGE', status: 'HOLD_T' }, { type: 'MILLWORK', status: 'HOLD_PM' }])).toBe(true);
  });
  it('is not on hold when a type has one held row and one working row', () => {
    expect(allTypesOnHold([{ type: 'IMAGE', status: 'HOLD_T' }, { type: 'IMAGE', status: 'ORDERED' }])).toBe(false);
  });
  it('is not on hold with no rows', () => {
    expect(allTypesOnHold([])).toBe(false);
  });
});
