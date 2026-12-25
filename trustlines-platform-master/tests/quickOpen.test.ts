import { describe, expect, it } from 'vitest';
import { parseQuickProject, trustMissing, trustNumberOf, type TrustReadyProject } from '@/lib/projects/quickOpen';
import { cleanRequired } from '@/lib/settings/projectRequired';
import { buildDropboxProjectPath } from '@/lib/dropbox/paths';

const PM = '11111111-1111-4111-8111-111111111111';
const TPM = '22222222-2222-4222-8222-222222222222';
const good = {
  region: 'TLINES_SE', serviceLine: 'store_maker', customerName: 'Karan Singh', city: 'Atlanta', street: '1 Main', state: 'GA',
  categories: ['Millwork', 'Ceiling'], categoryValues: { Millwork: 1000, Ceiling: '250.5' },
  estDeliveryDate: '2027-03-01', tlinesPmId: PM, trustlinesPmId: TPM,
};
const ALL = cleanRequired(['customerName', 'city', 'street', 'state', 'types', 'typeAmounts', 'estDeliveryDate', 'tlinesPm', 'trustlinesPm']);

describe('parseQuickProject', () => {
  it('needs only region and service line by default', () => {
    const r = parseQuickProject({ region: 'TLINES_SE', serviceLine: 'store_maker' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.input).toMatchObject({ customerName: '', categories: [], estDeliveryDate: null, tlinesPmId: null, trustlinesPmId: null });
    const bad = parseQuickProject({});
    expect(!bad.ok && bad.errors).toEqual(['Region', 'Service line']);
  });
  it('accepts a complete form when everything is required', () => {
    const r = parseQuickProject(good, ALL);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.input.categoryValues).toEqual({ Millwork: 1000, Ceiling: 250.5 });
  });
  it('lists what the settings require', () => {
    const r = parseQuickProject({ ...good, categoryValues: { Millwork: 1000 }, trustlinesPmId: '' }, ALL);
    expect(!r.ok && r.errors).toEqual(['Amount for Ceiling', 'Trust Lines PM']);
  });
  it('still checks the shape of what was given', () => {
    const r = parseQuickProject({ region: 'TLINES_SE', serviceLine: 'store_maker', estDeliveryDate: 'soon', categories: ['Millwork'], categoryValues: { Millwork: -1 } });
    expect(!r.ok && r.errors).toEqual(['Amount for Millwork (a number above 0)', 'Estimated delivery date (not a date)']);
  });
  it('drops unknown types and path characters in the customer name', () => {
    const r = parseQuickProject({ ...good, categories: ['Millwork', 'Rocket'], customerName: 'A/B: C' });
    expect(r.ok && r.input.categories).toEqual(['Millwork']);
    expect(r.ok && r.input.customerName).toBe('A B C');
  });
});

describe('trust readiness', () => {
  const p: TrustReadyProject = {
    id: 'x', code: 'STSE 512', region: 'TLINES_SE', categories: ['Millwork'], category_values: { Millwork: 10 },
    site_location: 'Atlanta - GA', dropbox_root_path: '/D-Projects/T LINES/1-Store Maker/T Lines SE Projects/Under Working/Clients/Karan Singh/STSE 512 - Atlanta - GA',
    est_delivery_date: '2027-01-01', tlines_pm_id: PM, trustlines_pm_id: TPM, delivered_to_trust_at: null, created_by: PM,
  };
  const bare = { ...p, category_values: null, trustlines_pm_id: null, dropbox_root_path: null, site_location: null, categories: [] };
  it('by default only the number and region count', () => {
    expect(trustMissing(bare)).toEqual([]);
    expect(trustMissing({ ...bare, code: 'STSE O-3' })).toEqual(['A plain project number (the Trust System takes digits only)']);
  });
  it('names what the settings require', () => {
    expect(trustMissing({ ...p, category_values: null, trustlines_pm_id: null, dropbox_root_path: null }, ALL))
      .toEqual(['Customer name', 'Amount for Millwork', 'Trust Lines PM']);
    expect(trustMissing(p, ALL)).toEqual([]);
  });
  it('reads the Trust number', () => {
    expect(trustNumberOf('STSE 512')).toBe(512);
    expect(trustNumberOf('STNW 408 MARKET')).toBeNull();
    expect(trustNumberOf('STSE P12P-R')).toBeNull();
  });
});

describe('dropbox folder without an address', () => {
  it('is just the number', () => {
    const base = { dropboxSection: '1-Store Maker', dropboxRegion: 'T Lines SE Projects', dropboxStatus: 'Under Working', projectNo: 'STSE 512' };
    expect(buildDropboxProjectPath({ ...base, dropboxClientType: 'Individuals', address: '' } as never).projectFolderPath)
      .toBe('/D-Projects/T LINES/1-Store Maker/T Lines SE Projects/Under Working/Individiuals/STSE 512');
    expect(buildDropboxProjectPath({ ...base, dropboxClientType: 'Clients', dropboxClientName: 'Acme', address: 'Atlanta - GA' } as never).projectFolderPath)
      .toBe('/D-Projects/T LINES/1-Store Maker/T Lines SE Projects/Under Working/Clients/Acme/STSE 512 - Atlanta - GA');
  });
});
