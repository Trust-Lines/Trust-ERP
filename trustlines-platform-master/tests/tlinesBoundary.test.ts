import { describe, expect, it } from 'vitest';
import { hidesTlinesData } from '@/lib/dashboard/tlinesBoundary';

describe('Trust Lines side never gets T-Lines dashboard data', () => {
  it('hides it from Trust Lines PMs and Trust Lines staff', () => {
    expect(hidesTlinesData('trustlines_pm', null)).toBe(true);
    expect(hidesTlinesData('pm_millwork', 'trust_lines')).toBe(true);
  });
  it('keeps it for the T-Lines side, the general manager and the ops manager', () => {
    expect(hidesTlinesData('tlines_pm', null)).toBe(false);
    expect(hidesTlinesData('sales_marketing_manager', null)).toBe(false);
    expect(hidesTlinesData('trustlines_pm', 't_lines')).toBe(false);
    expect(hidesTlinesData('general_manager', 'trust_lines')).toBe(false);
    expect(hidesTlinesData('ops_manager', 'trust_lines')).toBe(false);
  });
});
