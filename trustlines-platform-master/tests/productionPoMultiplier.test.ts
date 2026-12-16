import { describe, expect, it } from 'vitest';
import { normalizeSign, poRollup, signStyle, PO_SIGN_OPTIONS } from '@/lib/production/statuses';
import { formatMultiplier, typePoUsd } from '@/lib/production/multiplier';
import { productionAccess } from '@/lib/production/access';
import { COLS, money } from '@/components/platform/production/operational-board/boardStyles';

describe('Production Board — PO / USD, MULTIPLIER, NEED REVISION', () => {
  it('keeps NEED_REVISION instead of reading it as Not Signed', () => {
    expect(normalizeSign('NEED_REVISION')).toBe('NEED_REVISION');
    expect(signStyle('NEED_REVISION').label).toBe('Need revision');
    expect(PO_SIGN_OPTIONS.map(o => o.value)).toContain('NEED_REVISION');
  });

  it('rolls a type group up like the Trust System', () => {
    expect(poRollup(['SIGNED', 'SIGNED'])).toBe('SIGNED');
    expect(poRollup(['NEED_REVISION', 'WAITING_T_TO_SIGN'])).toBe('NEED_REVISION');
    expect(poRollup(['NOT_SIGNED', 'READY_TO_SIGN'])).toBe('READY_TO_SIGN');
  });

  it('one PO price per type: the first non-empty, non-zero row', () => {
    expect(typePoUsd([null, 0, '8784', 12])).toBe(8784);
    expect(typePoUsd([null, ''])).toBeNull();
    expect(money('poUsd', 8784)).toBe('$ 8,784.00');
  });

  it('shows multipliers with an X', () => {
    expect(formatMultiplier(1.74)).toBe('1.74X');
    expect(formatMultiplier(3)).toBe('3X');
    expect(formatMultiplier(null)).toBe('');
  });

  it('puts MULTIPLIER and PO / USD right before PF/USD', () => {
    const i = COLS.indexOf('pfUsd');
    expect(COLS.slice(i - 2, i + 1)).toEqual(['multiplier', 'poUsd', 'pfUsd']);
  });

  it('is opt-in and never for T-Lines PM', () => {
    expect(productionAccess('general_manager', {}).viewPo).toBe(true);
    expect(productionAccess('ops_manager', { 'page.production': true }).viewMultiplier).toBe(false);
    expect(productionAccess('ops_manager', { 'page.production': true, 'prod.view_po': true }).viewPo).toBe(true);
    expect(productionAccess('tlines_pm', { all: true }).viewPo).toBe(false);
    expect(productionAccess('tlines_pm', { all: true }).viewMultiplier).toBe(false);
  });
});
