import { describe, expect, it } from 'vitest';
import { containerOptions, normalizeContainer, parseCell, splitContainers } from '@/components/platform/production/operational-board/CellEditors';

describe('board cell editors', () => {
  it('parses dates, amounts and text', () => {
    expect(parseCell('date', '2026-12-29')).toBe('2026-12-29');
    expect(parseCell('date', '')).toBeNull();
    expect(parseCell('date', '29/12/2026')).toBeUndefined();
    expect(parseCell('money', '1,250.50')).toBe(1250.5);
    expect(parseCell('money', '$ 99,9')).toBe(99.9);
    expect(parseCell('money', 'abc')).toBeUndefined();
    expect(parseCell('text', '  50% advance ')).toBe('50% advance');
  });
  it('turns a bare number into a container name', () => {
    expect(normalizeContainer('23')).toBe('CONTAINER 23');
    expect(normalizeContainer(' air  cargo ')).toBe('AIR CARGO');
    expect(splitContainers('3, container 5,')).toEqual(['CONTAINER 3', 'CONTAINER 5']);
  });
  it('lists CONTAINER 1-20 first, then used names', () => {
    const o = containerOptions(['CONTAINER 23, TRUCK', null]);
    expect(o.slice(0, 2)).toEqual(['CONTAINER 1', 'CONTAINER 2']);
    expect(o).toContain('CONTAINER 23');
    expect(o.at(-1)).toBe('TRUCK');
    expect(o.indexOf('CONTAINER 23')).toBe(20);
  });
});
