import { describe, expect, it } from 'vitest';
import { approvalForFolder, approvalStatus, proposalVersions, type DesignApproval } from '@/lib/design/approvals';
import { pageAllowed } from '@/lib/permissions/catalog';

const a = (item: DesignApproval['item'], version = ''): DesignApproval => ({ item, version, approvedBy: 'u', approvedByName: 'U', approvedAt: '2026-12-28' });

describe('design approvals', () => {
  it('finds the boxed folders only', () => {
    expect(approvalForFolder('3-Design proposal')?.item).toBe('design_proposal');
    expect(approvalForFolder('5-MatterPort')).toBeNull();
  });
  it('lists proposal versions in number order', () => {
    expect(proposalVersions(['v10', 'Old', 'V2 - revised', 'v1', '1-PDF'])).toEqual(['v1', 'V2 - revised', 'v10']);
  });
  it('counts a proposal per version, the rest as one box', () => {
    expect(approvalStatus('estimate', [a('estimate')], [])).toEqual({ done: 1, total: 1 });
    expect(approvalStatus('design_proposal', [a('design_proposal', 'V1')], ['v1', 'v2'])).toEqual({ done: 1, total: 2 });
  });
  it('only the GM signs until the GM chooses', () => {
    expect(pageAllowed('general_manager', {}, 'sign.design_proposal')).toBe(true);
    expect(pageAllowed('design_lead', {}, 'sign.design_proposal')).toBe(false);
    expect(pageAllowed('design_lead', { 'sign.design_proposal': true }, 'sign.design_proposal')).toBe(true);
  });
});

describe('a proposal without version folders', () => {
  it('has one box for the whole proposal', () => {
    expect(approvalStatus('design_proposal', [a('design_proposal')], [])).toEqual({ done: 1, total: 1 });
    expect(approvalStatus('design_proposal', [], [])).toEqual({ done: 0, total: 1 });
  });
});
