import { describe, it, expect } from 'vitest';
import { trustItemsForLifecycle } from '@/lib/lifecycle/cockpitData';
import { deriveTypeState } from '@/lib/lifecycle/projectLifecycle';
import type { TrustProject } from '@/lib/trust/board';

const trust = (items: TrustProject['items']): TrustProject => ({
  id: 'p1', projectNo: '409', name: 'X', address: null, bucket: 'TLINES_NE', status: 'PRE_PROJECT',
  types: null, createdAt: '2026-01-01', deletedAt: null, items,
});
const item = (status: string, po = 'SIGNED', pf = 'SIGNED', pfCode: string | null = 'PF-1') =>
  ({ type: 'SHELVING', status, pfCode, pfSignStatus: pf, poSignStatus: po, containerNo: null, containerDate: null });

describe('trustItemsForLifecycle', () => {
  it('maps Trust statuses and signatures onto the lifecycle item', () => {
    const [a, b, c] = trustItemsForLifecycle(trust([
      item('TO_ORDER'), item('ORDERED', 'WAITING_T_TO_SIGN', 'SIGNED_WITH_EST_PRICE'), item('NOT_ORDERED', 'NOT_SIGNED', 'NOT_SIGNED', null),
    ]));
    expect(a).toMatchObject({ type: 'Shelving', status: 'NOT_ORDERED', poSignStatus: 'SIGNED', hasVendor: true });
    expect(deriveTypeState(a, '2026-12-24').subPhase).toBe('READY_TO_ORDER');
    expect(b).toMatchObject({ status: 'ORDERED', poSignStatus: 'READY_TO_SIGN', pfSignStatus: 'SIGNED' });
    expect(c).toMatchObject({ status: 'NOT_ORDERED', hasVendor: false });
  });
  it('handles a project with no items', () => {
    expect(trustItemsForLifecycle(trust(null))).toEqual([]);
  });
});
