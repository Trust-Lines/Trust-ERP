import { describe, expect, it } from 'vitest';
import { isNoteField, noteBody, noteOf } from '@/components/platform/production/operational-board/BoardNotes';
import { dragData, dragRange } from '@/components/platform/production/operational-board/useDragFill';

describe('board notes', () => {
  const item = { id: 'a', statusNote: ' ', priceNotes: { pfUsd: 'est. price', invoice: 'paid half' } };
  it('reads notes, ignoring blanks', () => {
    expect(noteOf(item, 'status')).toBeNull();
    expect(noteOf(item, 'pfUsd')).toBe('est. price');
    expect(noteOf(item, 'pfTl')).toBeNull();
  });
  it('builds the PATCH body, keeping the other price notes', () => {
    expect(noteBody(item, 'status', ' wait for T ')).toEqual({ status_note: 'wait for T' });
    expect(noteBody(item, 'pfTl', 'x')).toEqual({ price_notes: { pfUsd: 'est. price', invoice: 'paid half', pfTl: 'x' } });
    expect(noteBody(item, 'pfUsd', null)).toEqual({ price_notes: { invoice: 'paid half' } });
    expect(noteBody({ priceNotes: { pfUsd: 'a' } }, 'pfUsd', '')).toEqual({ price_notes: null });
  });
  it('knows the note columns', () => {
    expect(isNoteField('invoiceTl')).toBe(true);
    expect(isNoteField('vendor')).toBe(false);
  });
  it('marks draggable cells only where the role may edit', () => {
    expect(dragData('status', { id: 'a' }, true)).toEqual({ 'data-drag-col': 'status', 'data-item-id': 'a' });
    expect(dragData('status', { id: 'a' }, false)).toBeUndefined();
    expect(dragData('pf', {}, true)).toBeUndefined();
  });
});


describe('dragRange', () => {
  const col = ['a', 'b', 'c', 'd', 'e'];
  it('takes every cell between start and pointer, both directions', () => {
    expect(dragRange(col, 1, 3)).toEqual(['b', 'c', 'd']);
    expect(dragRange(col, 3, 1)).toEqual(['b', 'c', 'd']);
    expect(dragRange(col, 2, 2)).toEqual(['c']);
    expect(dragRange(col, -1, 2)).toEqual([]);
  });
});
