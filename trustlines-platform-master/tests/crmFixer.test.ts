import { describe, expect, it } from 'vitest';
import { duplicateGroups } from '@/components/platform/sales/CrmFixer';
import type { HubCustomer } from '@/lib/sales/clientsHub';

const c = (id: string, name: string, kind: 'client' | 'lead'): HubCustomer => ({
  id, kind, name, person: null, brandKeys: [], brands: [], region: null, ownerId: null, email: null, phone: null,
  projects: 0, activeProjects: 0, openOpps: 0, potentials: 0, opportunities: 0, furthestStage: null, lastWin: null, lastActivity: null, created: null, partner: null,
});

describe('duplicateGroups', () => {
  it('groups records with the same name however it is written, client and lead together', () => {
    const g = duplicateGroups([c('1', "Teddy's Market", 'client'), c('2', 'teddys market', 'lead'), c('3', 'Mike Patel', 'lead'), c('4', 'MIKE PATEL', 'lead'), c('5', 'Solo', 'client')]);
    expect(g.map(x => x.map(y => y.id).sort().join(',')).sort()).toEqual(['1,2', '3,4']);
  });
  it('leaves architects / contractors out — they are linked to clients, not merged', () => {
    const g = duplicateGroups([c('1', 'Acme', 'client'), { ...c('2', 'ACME', 'lead'), partner: 'contractor' }]);
    expect(g).toEqual([]);
  });
});

describe('partnerRole', () => {
  it('reads the ClickUp business type', async () => {
    const { partnerRole } = await import('@/lib/sales/clientsHub');
    expect(partnerRole(['architects'])).toBe('architect');
    expect(partnerRole(['Retail', 'Contractors'])).toBe('contractor');
    expect(partnerRole(['Retail'])).toBeNull();
    expect(partnerRole(null)).toBeNull();
  });
});

describe('merge preview', () => {
  it('offers the people named on the records as new contacts, unless they already are one', async () => {
    const { peopleToAdd } = await import('@/components/platform/sales/CrmFixer');
    const a = { ...c('1', 'Your Choice', 'client'), person: 'Prince Patel', email: 'p@x.com' };
    const b = { ...c('2', 'Your Choice', 'client'), person: 'Ashok Patel', phone: '+1 570' };
    const d = { ...c('3', 'Your Choice', 'lead'), person: null };
    const offers = peopleToAdd([a, b, d], { '2': [{ id: 'k', prospect_id: '2', name: 'ashok patel', title: null, email: null, phone: null, is_primary: true }] });
    expect(offers.map(o => o.name)).toEqual(['Prince Patel']);
    expect(offers[0].email).toBe('p@x.com');
  });
  it('warns when the records name different people or have different e-mails', async () => {
    const { mergeWarnings } = await import('@/components/platform/sales/CrmFixer');
    const w = mergeWarnings([
      { ...c('1', 'Your Choice', 'client'), person: 'Prince Patel', email: 'a@x.com' },
      { ...c('2', 'Your Choice', 'client'), person: 'Ashok Patel', email: 'b@x.com' },
    ]);
    expect(w.some(x => x.includes('2 different people'))).toBe(true);
    expect(w.some(x => x.includes('2 different e-mails'))).toBe(true);
    expect(mergeWarnings([c('1', 'Solo', 'client'), c('2', 'solo', 'lead')])).toEqual([]);
  });
});
