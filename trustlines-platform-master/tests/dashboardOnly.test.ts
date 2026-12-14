import { describe, it, expect } from 'vitest';
import { pageAllowed, permCan, DEFAULT_PERMISSIONS } from '@/lib/permissions/catalog';
import { withDashboardOnly, dashboardOnlyPathAllowed } from '@/lib/permissions/dashboardOnly';

describe('dashboard-only people (migration 168)', () => {
  const tl = DEFAULT_PERMISSIONS.trustlines_pm;

  it('leaves the role alone when the flag is off', () => {
    expect(pageAllowed('trustlines_pm', withDashboardOnly(tl, false), 'page.production')).toBe(true);
  });

  it('allows the Dashboard and refuses every other page when on', () => {
    const p = withDashboardOnly(tl, true);
    expect(pageAllowed('trustlines_pm', p, 'page.dashboard')).toBe(true);
    for (const k of ['page.production', 'page.projects', 'page.settings', 'page.installation', 'page.customers']) {
      expect(pageAllowed('trustlines_pm', p, k)).toBe(false);
      expect(permCan(p, k)).toBe(false);
    }
  });

  it('keeps non-page permissions of the role', () => {
    const p = withDashboardOnly({ 'edit.installation': true }, true);
    expect(permCan(p, 'edit.installation')).toBe(true);
  });

  it('lets only the dashboard, auth and API paths through', () => {
    expect(dashboardOnlyPathAllowed('/dashboard')).toBe(true);
    expect(dashboardOnlyPathAllowed('/api/tlines-dashboard/card')).toBe(true);
    expect(dashboardOnlyPathAllowed('/projects')).toBe(false);
    expect(dashboardOnlyPathAllowed('/home')).toBe(false);
    expect(dashboardOnlyPathAllowed('/dashboards-x')).toBe(false);
  });
});
