import { describe, expect, it } from 'vitest';
import { brandKey, buildHub, canonicalSpelling, isStale, type OppIn, type PotIn, type ProspectIn } from '@/lib/sales/clientsHub';

const prospect = (id: string, name: string, extra: Partial<ProspectIn> = {}): ProspectIn => ({
  id, display_name: name, person_name: null, organization_name: name, brand_name: null,
  main_email: null, main_phone: null, region: null, owner_id: null, ...extra,
});
const opp = (id: string, prospect_id: string, stage: string, extra: Partial<OppIn> = {}): OppIn => ({
  id, prospect_id, title: `Opp ${id}`, brand: null, stage, estimated_value: 1000, currency: 'USD', region: null, state: null,
  sales_owner_id: null, project_id: null, expected_close_date: null, won_at: null, closed_at: null,
  created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-02T00:00:00Z', external_project_code: null, ...extra,
});
const pot = (id: string, prospect_id: string, extra: Partial<PotIn> = {}): PotIn => ({
  id, prospect_id, title: `Pot ${id}`, brand: null, status: 'identified', external_stage_label: null, region: null, state: null,
  assigned_to: null, last_contact_at: null, created_at: '2026-09-01T00:00:00Z', updated_at: null, external_project_code: null, ...extra,
});

describe('brandKey', () => {
  it('groups spellings of the same brand', () => {
    expect(brandKey('teddys')).toBe('teddys');
    expect(brandKey("Teddy's")).toBe('teddys');
    expect(brandKey("Teddy's Market")).toBe('teddys');
    expect(brandKey('LIVEOAK')).toBe(brandKey('Live Oak'));
    expect(brandKey('Nick & Moes')).toBe(brandKey('Nick and Moes'));
    expect(brandKey('ON THE GO MARKET')).toBe(brandKey('On the Go Market'));
  });
  it('treats placeholders as no brand', () => {
    for (const v of ['N/A', 'Unbranded', '-', '', null, 'TBD']) expect(brandKey(v)).toBeNull();
  });
  it('keeps short names whole ("MY MART" is not cut)', () => {
    expect(brandKey('Market')).toBe('market');
  });
});

describe('canonicalSpelling', () => {
  it('prefers the properly written, fuller spelling over the most used one', () => {
    expect(canonicalSpelling({ teddys: 19, "Teddy's": 3, "Teddy's Market": 1 })).toBe("Teddy's Market");
    expect(canonicalSpelling({ 'ON THE GO MARKET': 5, 'On the Go Market': 2 })).toBe('On the Go Market');
    expect(canonicalSpelling({ 'your Choice': 12, 'Your Choice': 2 })).toBe('Your Choice');
  });
});

describe('buildHub', () => {
  const hub = buildHub({
    prospects: [prospect('p1', 'Mike Patel'), prospect('p2', 'Jane Doe'), prospect('p3', 'Trust Co'), prospect('p4', 'No deals')],
    opps: [
      opp('o1', 'p1', 'closed_won', { brand: 'teddys', won_at: '2026-11-14T00:00:00Z' }),
      opp('o2', 'p1', 'proposal', { brand: "Teddy's Market" }),
      opp('o3', 'p2', 'proposal', { brand: 'Live Oak' }),
      opp('o4', 'p3', 'working_on_it_trust'),
    ],
    pots: [pot('t1', 'p2', { brand: 'LIVEOAK' })],
    projects: [], contacts: [],
  });
  const byId = Object.fromEntries(hub.customers.map(c => [c.id, c]));

  it('Client = Closed Won or Working on it Trust; others with a deal are Leads', () => {
    expect(byId.p1.kind).toBe('client');
    expect(byId.p3.kind).toBe('client');
    expect(byId.p2.kind).toBe('lead');
  });
  it('leaves out prospects with no deal (they stay in Marketing)', () => {
    expect(byId.p4).toBeUndefined();
  });
  it('names a record after its brand, keeping the person as the second line', () => {
    expect(byId.p1.name).toBe("Teddy's Market");
    expect(byId.p1.person).toBe('Mike Patel');
    expect(byId.p3.name).toBe('Trust Co');
  });
  it('one brand row per brand, all spellings listed', () => {
    const live = hub.brands.find(b => b.key === brandKey('Live Oak'))!;
    expect(live.variants).toEqual(['LIVEOAK', 'Live Oak']);
    expect(live.opps).toBe(1);
    expect(live.pots).toBe(1);
  });
  it('counts open opportunities and the last win', () => {
    expect(byId.p1.openOpps).toBe(1);
    expect(byId.p1.lastWin).toBe('2026-11-14T00:00:00Z');
  });
});

describe('isStale', () => {
  it('flags 30+ days without activity', () => {
    const now = new Date('2026-12-31T00:00:00Z').getTime();
    expect(isStale('2026-11-01T00:00:00Z', now)).toBe(true);
    expect(isStale('2026-12-20T00:00:00Z', now)).toBe(false);
  });
});

describe('official brands (migration 201)', () => {
  it('a brand_id or any saved spelling lands on the official brand', async () => {
    const { brandResolver } = await import('@/lib/sales/clientsHub');
    const r = brandResolver([{ id: 'b1', name: "Teddy's Market", aliases: ['TEDDY', 'teddys'] }]);
    expect(r.key('TEDDY', null)).toBe('id:b1');
    expect(r.key("Teddy's", null)).toBe('id:b1');
    expect(r.key('anything', 'b1')).toBe('id:b1');
    expect(r.key('Live Oak', null)).toBe('liveoak');
    expect(r.officialName('id:b1')).toBe("Teddy's Market");
  });
  it('the hub shows the official name and marks the brand official', () => {
    const hub = buildHub({
      prospects: [prospect('p1', 'Karan Singh')],
      opps: [opp('o1', 'p1', 'closed_won', { brand: 'TEDDY' })],
      pots: [], projects: [], contacts: [],
      brands: [{ id: 'b1', name: "Teddy's Market", aliases: ['TEDDY'] }],
    });
    expect(hub.customers[0].name).toBe("Teddy's Market");
    expect(hub.brands[0]).toMatchObject({ key: 'id:b1', official: true, name: "Teddy's Market" });
  });
});
