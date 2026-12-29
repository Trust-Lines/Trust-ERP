import { describe, expect, it } from 'vitest';
import { codeWithNumber, nameWithCode, rewritePfCode } from '@/lib/production/renumber';
import { halfBadge, oldDuplicate } from '@/components/platform/production/operational-board/BoardRows';

describe('Edit Project No', () => {
  it('swaps the number in the project code', () => {
    expect(codeWithNumber('STSE 460', '445')).toBe('STSE 445');
    expect(codeWithNumber('STW 1185', '1200')).toBe('STW 1200');
  });
  it('rewrites PF codes that carry the old number only', () => {
    expect(rewritePfCode('YSM-440-M01', '440', '445')).toBe('YSM-445-M01');
    expect(rewritePfCode('KYA-440-F02', '440', '445')).toBe('KYA-445-F02');
    expect(rewritePfCode('YSM-4400-M01', '440', '445')).toBeNull();
    expect(rewritePfCode('MANUAL-01', '440', '445')).toBeNull();
  });
  it('keeps the name in step when it starts with the code', () => {
    expect(nameWithCode('STSE 460 - Cherry Hill', 'STSE 460', 'STSE 445')).toBe('STSE 445 - Cherry Hill');
    expect(nameWithCode('Cherry Hill - NJ', 'STSE 460', 'STSE 445')).toBe('Cherry Hill - NJ');
  });
});

describe('project number badges', () => {
  it('shows the half', () => {
    expect(halfBadge({ halfOfYear: 'FIRST_HALF', halfYear: 2027 })?.label).toBe('2027 · 1st Half');
    expect(halfBadge({ halfOfYear: 'SECOND_HALF', halfYear: 2027 })?.title).toBe('Assigned to 2027 Second Half');
    expect(halfBadge({ halfOfYear: null, halfYear: null })).toBeNull();
  });
  it('spots an old duplicate', () => {
    expect(oldDuplicate('440')).toBeNull();
    const o = oldDuplicate('440_OLD_1767000000000');
    expect(o?.base).toBe('440');
    expect(o?.title).toMatch(/^Renamed on \d{2}\/\d{2}\/\d{4}/);
  });
});
