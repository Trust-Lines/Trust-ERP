import { describe, expect, it } from 'vitest';
import { installFits } from '@/lib/workspace/live';

describe('installFits', () => {
  it('keeps the 12P stages apart', () => {
    expect(installFits('STSE P12P-R', '#12PR')).toBe(true);
    expect(installFits('STSE P12P-R', '#12PW')).toBe(false);
    expect(installFits('STSE P12P-R', '#12PG')).toBe(false);
    expect(installFits('STSE 12P-W-ST2', '#12PW')).toBe(true);
    expect(installFits('STSE 12P-W-ST2', '#12PR')).toBe(false);
  });
  it('keeps 408 EXPRESS and 408 MARKET apart', () => {
    expect(installFits('STNW 408 EXPRESS', '#408EX')).toBe(true);
    expect(installFits('STNW 408 EXPRESS', '#408M')).toBe(false);
    expect(installFits('STNW 408 MARKET', '#408M')).toBe(true);
  });
  it('a bare number fits every stage, and stage 1 fits the main project', () => {
    expect(installFits('STNW 343 ST3', '#343')).toBe(true);
    expect(installFits('PSNW 480', '#480 STG 1')).toBe(true);
    expect(installFits('STNW 480-STG2', '#480 STG 1')).toBe(false);
    expect(installFits('STNE 409', '#409')).toBe(true);
  });
});
