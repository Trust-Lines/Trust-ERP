import { describe, expect, it } from 'vitest';
import { NO_YEAR, periodLabel, trustPeriod, yearChoices, yearMatches } from '@/lib/board/cardYear';

describe('card year', () => {
  it('reads the Trust project year and half', () => {
    expect(trustPeriod({ halfYear: 2026, halfOfYear: 'SECOND_HALF' })).toEqual({ year: 2026, half: 'SECOND_HALF', source: 'trust' });
    expect(trustPeriod({ halfYear: '2025', halfOfYear: null })).toEqual({ year: 2025, half: null, source: 'trust' });
    expect(trustPeriod({ halfYear: null })).toBeNull();
    expect(trustPeriod({ halfYear: 1999 })).toBeNull();
    expect(trustPeriod(null)).toBeNull();
  });
  it('labels', () => {
    expect(periodLabel({ year: 2026, half: 'FIRST_HALF' })).toBe('2026 · H1');
    expect(periodLabel({ year: 2026, half: null })).toBe('2026');
    expect(periodLabel(null)).toBe('');
  });
  it('filters by year, with "No year"', () => {
    const p = { year: 2026 };
    expect(yearMatches(new Set(), p)).toBe(true);
    expect(yearMatches(new Set(['2026']), p)).toBe(true);
    expect(yearMatches(new Set(['2025']), p)).toBe(false);
    expect(yearMatches(new Set([NO_YEAR]), null)).toBe(true);
    expect(yearMatches(new Set(['2026']), null)).toBe(false);
  });
  it('offers two years back and two ahead', () => {
    expect(yearChoices(new Date('2026-12-30'))).toEqual([2024, 2025, 2026, 2027, 2028]);
  });
});
