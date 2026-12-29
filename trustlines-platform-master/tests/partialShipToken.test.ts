import { describe, expect, it } from 'vitest';
import { keysFromPicks, rowToken } from '@/lib/board/partialShipToken';

describe('partial ship row tokens', () => {
  const keys = ['pf:STNE-440-M1', 'pf:STNE-440-C1', 'IMAGE#1'];
  it('hides the PF code and is stable per project + row', () => {
    const t = rowToken('440', keys[0]);
    expect(t.startsWith('t:')).toBe(true);
    expect(t).not.toContain('STNE');
    expect(rowToken(' 440 ', keys[0])).toBe(t);
    expect(rowToken('441', keys[0])).not.toBe(t);
  });
  it('turns tokens (and real keys) back into keys, refusing unknown picks', () => {
    expect(keysFromPicks('440', [rowToken('440', keys[1]), 'IMAGE#1'], keys)).toEqual(['pf:STNE-440-C1', 'IMAGE#1']);
    expect(keysFromPicks('440', [rowToken('441', keys[1])], keys)).toBeNull();
    expect(keysFromPicks('440', ['pf:NOPE'], keys)).toBeNull();
  });
});
