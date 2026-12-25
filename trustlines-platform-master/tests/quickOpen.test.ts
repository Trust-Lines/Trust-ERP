import { describe, expect, it } from 'vitest';
import { parseQuickProject, trustMissing, trustNumberOf, type TrustReadyProject } from '@/lib/projects/quickOpen';

const PM = '11111111-1111-4111-8111-111111111111';
const TPM = '22222222-2222-4222-8222-222222222222';
const good = {
  region: 'TLINES_SE', serviceLine: 'store_maker', customerName: 'Karan Singh', city: 'Atlanta', street: '1 Main', state: 'GA',
  categories: ['Millwork', 'Ceiling'], categoryValues: { Millwork: 1000, Ceiling: '250.5' },
  estDeliveryDate: '2027-03-01', tlinesPmId: PM, trustlinesPmId: TPM,
};

describe('parseQuickProject', () => {
  it('accepts a complete form', () => {
    const r = parseQuickProject(good);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.input.categoryValues).toEqual({ Millwork: 1000, Ceiling: 250.5 });
  });
  it('lists what is missing, including an amount per type', () => {
    const r = parseQuickProject({ ...good, categoryValues: { Millwork: 1000 }, trustlinesPmId: '', region: 'XX' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual(['Region', 'Amount for Ceiling', 'Trust Lines PM']);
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
  it('a complete project is ready', () => expect(trustMissing(p)).toEqual([]));
  it('names what is missing', () => {
    expect(trustMissing({ ...p, code: 'STSE O-3', category_values: null, trustlines_pm_id: null, dropbox_root_path: null }))
      .toEqual(['A plain project number (the Trust System takes digits only)', 'Customer name', 'Amount for Millwork', 'Trust Lines PM']);
  });
  it('reads the Trust number', () => {
    expect(trustNumberOf('STSE 512')).toBe(512);
    expect(trustNumberOf('STNW 408 MARKET')).toBeNull();
    expect(trustNumberOf('STSE P12P-R')).toBeNull();
  });
});
