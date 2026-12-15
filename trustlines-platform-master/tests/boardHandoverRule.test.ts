import { describe, expect, it } from 'vitest';
import { opensInTrust, trustOpenWarning } from '@/lib/board/handoverRule';

describe('opensInTrust', () => {
  it('opens when a card leaves Clients Opportunity (or no stage) for the first Trust step', () => {
    expect(opensInTrust('finalization', 'opportunity')).toBe(true);
    expect(opensInTrust('technical', 'none')).toBe(true);
    expect(opensInTrust('finalization', null)).toBe(true);
    expect(opensInTrust('finalization', undefined)).toBe(true);
  });
  it('does not open for later stages, moves between Trust steps, or back to automatic', () => {
    expect(opensInTrust('production', 'opportunity')).toBe(false);
    expect(opensInTrust('finalization', 'technical')).toBe(false);
    expect(opensInTrust(null, 'opportunity')).toBe(false);
    expect(opensInTrust('opportunity', 'finalization')).toBe(false);
  });
  it('warns that moving back does not remove it', () => {
    const w = trustOpenWarning('467', 'Finalization');
    expect(w).toContain('#467 → Finalization');
    expect(w).toContain('does NOT remove it');
  });
});
