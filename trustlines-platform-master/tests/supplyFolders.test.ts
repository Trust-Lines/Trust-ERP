import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/supabase/server', () => ({ requireUser: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
import { insideSupplyRoots, isSupplyCandidate } from '@/lib/supply/folders';

const ROOT = '/TRUSTLINES/TRUST LINES DS/Supply/D-Projects/T LINES';

describe('Supply folder matching', () => {
  it('accepts only folders under the Supply roots', () => {
    expect(insideSupplyRoots(`${ROOT}/1-Store Maker/x/460 -Bowdon`)).toBe(true);
    expect(insideSupplyRoots('/TRUSTLINES/TRUST LINES DS/Design/T LINES/x')).toBe(false);
    expect(insideSupplyRoots(`${ROOT}/../Design`)).toBe(false);
  });
  it('does not offer a project\'s inner folders', () => {
    expect(isSupplyCandidate(`${ROOT}/a/460 -Bowdon`)).toBe(true);
    expect(isSupplyCandidate(`${ROOT}/a/460 -Bowdon/1-Finalization/5-Plan Layout`)).toBe(false);
  });
});
