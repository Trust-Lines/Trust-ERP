import { describe, expect, it } from 'vitest';
import { duplicateGroups } from '@/components/platform/sales/CrmFixer';
import type { HubCustomer } from '@/lib/sales/clientsHub';

const c = (id: string, name: string, kind: 'client' | 'lead'): HubCustomer => ({
  id, kind, name, person: null, brandKeys: [], brands: [], region: null, ownerId: null, email: null, phone: null,
  projects: 0, activeProjects: 0, openOpps: 0, potentials: 0, opportunities: 0, furthestStage: null, lastWin: null, lastActivity: null, created: null,
});

describe('duplicateGroups', () => {
  it('groups records with the same name however it is written, client and lead together', () => {
    const g = duplicateGroups([c('1', "Teddy's Market", 'client'), c('2', 'teddys market', 'lead'), c('3', 'Mike Patel', 'lead'), c('4', 'MIKE PATEL', 'lead'), c('5', 'Solo', 'client')]);
    expect(g.map(x => x.map(y => y.id).sort().join(',')).sort()).toEqual(['1,2', '3,4']);
  });
});
