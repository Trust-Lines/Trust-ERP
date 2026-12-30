import { describe, expect, it } from 'vitest';
import { followTrustRenames, remapItemKeys } from '@/lib/board/partialShip';

describe('remapItemKeys', () => {
  it('swaps the number inside PF codes, whole parts only; type keys stay', () => {
    expect(remapItemKeys(['pf:BTM-P12P-R-C01', 'pf:LTA-P12P-R-F01', 'CEILING#1', 'pf:XYZ-P12P-RR-M01'], 'P12P-R', '12P-R'))
      .toEqual(['pf:BTM-12P-R-C01', 'pf:LTA-12P-R-F01', 'CEILING#1', 'pf:XYZ-P12P-RR-M01']);
  });
  it('same number: unchanged', () => {
    expect(remapItemKeys(['pf:A-409-M1'], '409', '409')).toEqual(['pf:A-409-M1']);
  });
});

function fakeAdmin(rows: Record<string, unknown>[]) {
  const updates: { patch: Record<string, unknown>; id: unknown }[] = [];
  const admin = {
    from: () => ({
      select: () => ({ is: () => ({ limit: async () => ({ data: rows, error: null }) }) }),
      update: (patch: Record<string, unknown>) => ({ eq: (_c: string, id: unknown) => { const done = { error: null }; updates.push({ patch, id }); return { is: async () => done, eq: async () => done }; } }),
    }),
  };
  return { admin, updates };
}

describe('followTrustRenames', () => {
  it('links a shipment to its Trust project by number, then moves a renamed one with an audit entry', async () => {
    const { admin, updates } = fakeAdmin([
      { id: 'a', project_no: '409', items: ['pf:A-409-M1'], trust_project_id: null },
      { id: 'b', project_no: 'P12P-R', items: ['pf:BTM-P12P-R-C01'], trust_project_id: 't12' },
      { id: 'c', project_no: '436', items: [], trust_project_id: 't436' },
    ]);
    const audits: unknown[] = [];
    const r = await followTrustRenames(admin, [{ id: 't409', projectNo: '409' }, { id: 't12', projectNo: '12P-R' }, { id: 't436', projectNo: '436' }], async p => { audits.push(p); });
    expect(r).toEqual({ linked: 1, moved: 1 });
    expect(updates[0]).toEqual({ patch: { trust_project_id: 't409' }, id: 'a' });
    expect(updates[1].patch).toMatchObject({ project_no: '12P-R', items: ['pf:BTM-12P-R-C01'] });
    expect(audits).toHaveLength(1);
  });
  it('leaves it when the new number already has an open shipment', async () => {
    const { admin, updates } = fakeAdmin([
      { id: 'b', project_no: 'P12P-R', items: [], trust_project_id: 't12' },
      { id: 'd', project_no: '12P-R', items: [], trust_project_id: 'tx' },
    ]);
    const r = await followTrustRenames(admin, [{ id: 't12', projectNo: '12P-R' }], async () => {});
    expect(r.moved).toBe(0);
    expect(updates).toHaveLength(0);
  });
});
