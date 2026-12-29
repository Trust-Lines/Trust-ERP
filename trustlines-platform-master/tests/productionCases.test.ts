import { describe, expect, it } from 'vitest';
import { cleanTypeCode, doCode, doNumber, meCode, nextCaseIndex, suggestTypeCode, standardType } from '@/lib/production/cases';
import { resolveTypes } from '@/lib/production/customTypes';

describe('case codes', () => {
  it('numbers Missing & Extra cases per project + kind', () => {
    expect(meCode('440', 'EXTRA', 2)).toBe('440-EX-2');
    expect(meCode('12pw', 'MISSING', 1)).toBe('12PW-MS-1');
    expect(meCode('1150', 'REPLACEMENT', 3)).toBe('1150-RE-3');
    expect(nextCaseIndex([1, null, 3])).toBe(4);
    expect(nextCaseIndex([])).toBe(1);
  });
  it('numbers Direct Orders', () => {
    expect(doNumber('DO-07')).toBe(7);
    expect(doNumber('do8')).toBe(8);
    expect(doNumber('X-1')).toBeNull();
    expect(doCode(8)).toBe('DO-08');
    expect(doCode(123)).toBe('DO-123');
  });
});

describe('custom type short codes', () => {
  it('suggests a code like the Trust System', () => {
    expect(suggestTypeCode('Special Light')).toBe('SL');
    expect(suggestTypeCode('LIGHTING')).toBe('LIG');
    expect(suggestTypeCode('TV')).toBe('TV');
    expect(suggestTypeCode('a b c d')).toBe('ABC');
    expect(cleanTypeCode(' sl-1 ')).toBe('SL1');
    expect(cleanTypeCode('')).toBeNull();
    expect(standardType('millwork')).toBe('Millwork');
  });
  const known = [{ name: 'SPECIAL LIGHT', code: 'SL' }, { name: 'DISPLAY', code: 'DIS' }];
  it('reuses a known name (any case) with its code and keeps standard types', () => {
    expect(resolveTypes([{ type: 'special light' }, { type: 'ceiling' }], known)).toEqual({
      types: [{ type: 'SPECIAL LIGHT', code: 'SL' }, { type: 'Ceiling', code: null }],
    });
  });
  it('needs a free code for a new type', () => {
    expect(resolveTypes([{ type: 'Neon Sign' }], known)).toMatchObject({ status: 400 });
    expect(resolveTypes([{ type: 'Neon Sign', customTypeCode: 'dis' }], known)).toMatchObject({ status: 409 });
    expect(resolveTypes([{ type: 'Neon Sign', customTypeCode: 'ns' }], known)).toEqual({ types: [{ type: 'Neon Sign', code: 'NS' }] });
    expect(resolveTypes([{ type: '---' }], known)).toMatchObject({ status: 400 });
  });
  it('adds a type once', () => {
    expect(resolveTypes([{ type: 'Image' }, { type: 'IMAGE' }], known)).toEqual({ types: [{ type: 'Image', code: null }] });
  });
});
