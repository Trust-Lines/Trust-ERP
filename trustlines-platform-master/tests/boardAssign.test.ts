import { describe, expect, it } from 'vitest';
import { boardAssignAllowed } from '@/lib/board/assignAccess';

describe('boardAssignAllowed (Roles → Assign dashboard cards, or Coordinator)', () => {
  it('keeps the old default: GM, ops, sales & marketing manager', () => {
    expect(boardAssignAllowed('general_manager', {}, false)).toBe(true);
    expect(boardAssignAllowed('ops_manager', { all: true }, false)).toBe(true);
    expect(boardAssignAllowed('sales_marketing_manager', {}, false)).toBe(true);
    expect(boardAssignAllowed('tlines_pm', {}, false)).toBe(false);
  });
  it('follows the Roles page switch both ways', () => {
    expect(boardAssignAllowed('tlines_pm', { 'edit.board_assign': true }, false)).toBe(true);
    expect(boardAssignAllowed('sales_marketing_manager', { 'edit.board_assign': false }, false)).toBe(false);
  });
  it('gives it to a Coordinator, never to a Dashboard-only person', () => {
    expect(boardAssignAllowed('tlines_pm', {}, true)).toBe(true);
    expect(boardAssignAllowed('tlines_pm', { dashboard_only: true }, true)).toBe(false);
  });
});

describe('boardRightAllowed (Roles → Set the company of any dashboard card)', () => {
  it('GM and ops by default, a Coordinator too, the switch both ways', async () => {
    const { boardRightAllowed, BOARD_COMPANY_KEY } = await import('@/lib/board/assignAccess');
    expect(boardRightAllowed(BOARD_COMPANY_KEY, 'general_manager', {}, false)).toBe(true);
    expect(boardRightAllowed(BOARD_COMPANY_KEY, 'ops_manager', { all: true }, false)).toBe(true);
    expect(boardRightAllowed(BOARD_COMPANY_KEY, 'sales_marketing_manager', {}, false)).toBe(false);
    expect(boardRightAllowed(BOARD_COMPANY_KEY, 'tlines_pm', {}, true)).toBe(true);
    expect(boardRightAllowed(BOARD_COMPANY_KEY, 'tlines_pm', { 'edit.board_company': true }, false)).toBe(true);
    expect(boardRightAllowed(BOARD_COMPANY_KEY, 'tlines_pm', { dashboard_only: true }, true)).toBe(false);
  });
});
