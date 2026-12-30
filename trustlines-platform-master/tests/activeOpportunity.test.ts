import { describe, expect, it } from 'vitest';
import { isActiveCustomerDeal } from '@/lib/keyClients/server';
import { opensInTrust } from '@/lib/board/handoverRule';
import { BOARD_STAGES, BOARD_STAGE_LABEL } from '@/lib/board/stageOverride';

describe('Active Opportunity', () => {
  const active = { prospectIds: new Set(['p-chestnut']), keyClientIds: new Set(['k-teddy']) };
  it('a deal of a customer with a closed deal: by CRM account or by key client', () => {
    expect(isActiveCustomerDeal({ prospectId: 'p-chestnut', keyClientId: '' }, active)).toBe(true);
    expect(isActiveCustomerDeal({ prospectId: 'p-other', keyClientId: 'k-teddy' }, active)).toBe(true);
    expect(isActiveCustomerDeal({ prospectId: 'p-other', keyClientId: '' }, active)).toBe(false);
    expect(isActiveCustomerDeal({ prospectId: 'p-other', keyClientId: 'k-lenox' }, active)).toBe(false);
  });
  it('sits right after Clients Opportunity, and moving on from it hands the job to Trust like Opportunity', () => {
    expect(BOARD_STAGES.slice(0, 3)).toEqual(['opportunity', 'active_opportunity', 'finalization']);
    expect(BOARD_STAGE_LABEL.active_opportunity).toBe('Active Opportunity');
    expect(opensInTrust('finalization', 'active_opportunity')).toBe(true);
    expect(opensInTrust('active_opportunity', 'opportunity')).toBe(false);
  });
});
