import { describe, it, expect } from 'vitest';
import { archiveKey, archiveNotReady } from '@/lib/board/archive';
import { PAGE_LEGACY_ROLES, pageAllowed } from '@/lib/permissions/catalog';

describe('board archive', () => {
  it('keys a numbered card by its project number, so every card of the project leaves together', () => {
    expect(archiveKey({ kind: 'opportunity', id: 'a', projectNo: '408' })).toBe('no:408');
    expect(archiveKey({ kind: 'trust', id: 'b', projectNo: '#408' })).toBe('no:408');
    expect(archiveKey({ kind: 'trust', id: 'c', projectNo: 't1' })).toBe('no:T1');
  });
  it('keys a card without a number by itself', () => {
    expect(archiveKey({ kind: 'opportunity', id: 'abc', projectNo: null })).toBe('opportunity:abc');
    expect(archiveKey({ kind: 'project', id: 'x' })).toBe('project:x');
  });
  it('spots the missing table (migration 175 not run)', () => {
    expect(archiveNotReady({ code: '42P01', message: 'relation does not exist' })).toBe(true);
    expect(archiveNotReady({ code: '23505', message: 'duplicate key' })).toBe(false);
    expect(archiveNotReady(null)).toBe(false);
  });
  it('is the GM’s until the Roles page says otherwise', () => {
    expect(PAGE_LEGACY_ROLES['edit.board_archive']).toEqual(['general_manager']);
    expect(pageAllowed('general_manager', {}, 'edit.board_archive')).toBe(true);
    expect(pageAllowed('tlines_pm', {}, 'edit.board_archive')).toBe(false);
  });
});
