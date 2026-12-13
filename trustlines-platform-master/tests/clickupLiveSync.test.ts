import { describe, expect, it } from 'vitest';
import { planDealUpdate, resolveConflict, sameValue, stageNotice } from '@/lib/clickup/liveSync';

const NOW = '2026-12-13T10:00:00.000Z';

describe('sameValue', () => {
  it('compares dates by instant and blanks alike', () => {
    expect(sameValue('2026-12-01T00:00:00+00:00', '2026-12-01T00:00:00.000Z')).toBe(true);
    expect(sameValue(null, '')).toBe(true);
    expect(sameValue([], null)).toBe(true);
    expect(sameValue(5000, '5000')).toBe(true);
    expect(sameValue('A', 'B')).toBe(false);
  });
});

describe('planDealUpdate', () => {
  const snapshot = { brand: 'HUB', deadline: '2026-12-01T00:00:00.000Z', to_do_raw: 'call' };

  it('takes ClickUp’s new value for a field not touched here', () => {
    const row = { brand: 'HUB', deadline: '2026-12-01T00:00:00.000Z', to_do_raw: 'call' };
    const out = planDealUpdate(row, snapshot, { brand: 'HUB', deadline: '2027-01-15T00:00:00.000Z', to_do_raw: 'call' }, null, NOW);
    expect(out.patch).toEqual({ deadline: '2027-01-15T00:00:00.000Z' });
    expect(out.snapshot.deadline).toBe('2027-01-15T00:00:00.000Z');
    expect(out.conflicts).toEqual({});
  });

  it('keeps a field changed here and records what ClickUp says', () => {
    const row = { brand: 'HUB', deadline: '2026-12-20T00:00:00.000Z', to_do_raw: 'call' };   // edited in the app
    const out = planDealUpdate(row, snapshot, { brand: 'HUB', deadline: '2027-01-15T00:00:00.000Z', to_do_raw: 'call' }, null, NOW);
    expect(out.patch).toEqual({});
    expect(out.conflicts.deadline).toEqual({ clickup: '2027-01-15T00:00:00.000Z', at: NOW });
  });

  it('clears a conflict once both sides agree', () => {
    const row = { brand: 'HUB 2' };
    const out = planDealUpdate(row, { brand: 'HUB' }, { brand: 'HUB 2' }, { brand: { clickup: 'HUB 2', at: NOW } }, NOW);
    expect(out.patch).toEqual({});
    expect(out.conflicts).toEqual({});
  });

  it('does nothing when ClickUp did not change', () => {
    const out = planDealUpdate({ ...snapshot }, snapshot, { ...snapshot }, null, NOW);
    expect(out.patch).toEqual({});
    expect(out.conflicts).toEqual({});
  });
});

describe('stageNotice', () => {
  it('flags a Status OP stage move on an Opportunity, never applies it', () => {
    expect(stageNotice('opportunity', { stage: 'sales_accepted' }, 'Design Proposal SENT', NOW))
      .toEqual({ stage: { clickup: 'proposal', at: NOW, note: 'ClickUp Status OP: Design Proposal SENT' } });
    expect(stageNotice('opportunity', { stage: 'proposal' }, 'Design Proposal SENT', NOW)).toEqual({});
  });
  it('flags a Potential that ClickUp made an Opportunity', () => {
    expect(stageNotice('potential', {}, 'READY TO START', NOW).kind?.note).toMatch(/Convert to Opportunity/);
    expect(stageNotice('potential', {}, 'In Target List', NOW)).toEqual({});
  });
});

describe('resolveConflict', () => {
  const open = { deadline: { clickup: '2027-01-15', at: NOW }, stage: { clickup: 'closed_won', at: NOW } };
  it('takes ClickUp’s value', () => {
    expect(resolveConflict('opportunity', open, 'deadline', 'take')).toEqual({ patch: { deadline: '2027-01-15' }, conflicts: { stage: open.stage } });
  });
  it('keeps ours', () => {
    expect(resolveConflict('opportunity', open, 'deadline', 'keep').patch).toEqual({});
  });
  it('never closes a deal as won from here', () => {
    expect(resolveConflict('opportunity', open, 'stage', 'take').error).toMatch(/Handoffs/);
  });
});
