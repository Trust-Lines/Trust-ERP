import { describe, it, expect } from 'vitest';
import { duplicateDealNumbers, placedWithoutSource, type DealRow } from '@/lib/dataAlerts/checks';

const deal = (id: string, code: string, stage: string, extra: Partial<DealRow> = {}): DealRow => ({
  id, kind: 'opportunity', code, title: `Deal ${id}`, brand: 'AL BURAK', stage, stageLabel: null, createdAt: '2024-02-06', href: `/d/${id}`, ...extra,
});

describe('duplicateDealNumbers', () => {
  it('flags two open deals with one number as high', () => {
    const [a] = duplicateDealNumbers([deal('a', '240', 'on_hold'), deal('b', '240', 'on_hold'), deal('c', '185', 'on_hold')]);
    expect(a.subject).toBe('240');
    expect(a.severity).toBe('high');
    expect(a.details).toHaveLength(2);
    expect(a.fingerprint).toBe('a,b');
  });
  it('flags won deals sharing a number as medium', () => {
    expect(duplicateDealNumbers([deal('a', '252', 'closed_won'), deal('b', '252', 'closed_won')])[0].severity).toBe('medium');
  });
  it('leaves lost deals out (a lost quote, then won, is normal)', () => {
    expect(duplicateDealNumbers([deal('a', '228', 'closed_lost'), deal('b', '228', 'closed_won')])).toEqual([]);
  });
  it('matches numbers case- and space-insensitively and keeps titles on one line', () => {
    const [a] = duplicateDealNumbers([deal('a', 't1', 'closed_won', { title: 'Perry,\n112  Hampton' }), deal('b', ' T1 ', 'closed_won')]);
    expect(a.subject).toBe('T1');
    expect(a.details[0].label).toBe('Perry, 112 Hampton');
  });
});

describe('placedWithoutSource', () => {
  const placed = [{ projectNo: '261', stage: 'ready', stageLabel: 'Ready For Installation', setAt: null }];
  it('flags a PM-placed project that neither the Trust System nor our projects know', () => {
    const [a] = placedWithoutSource({ placed, trustNos: new Set(), appNos: new Set(), dealByNo: new Map([['261', deal('d', '261', 'closed_won', { brand: 'SPEEDY' })]]) });
    expect(a.title).toContain('#261 SPEEDY');
    expect(a.severity).toBe('medium');
  });
  it('is high when not even a Sales deal has the number', () => {
    expect(placedWithoutSource({ placed, trustNos: new Set(), appNos: new Set(), dealByNo: new Map() })[0].severity).toBe('high');
  });
  it('stays quiet once the Trust System or our projects have it', () => {
    expect(placedWithoutSource({ placed, trustNos: new Set(['261']), appNos: new Set(), dealByNo: new Map() })).toEqual([]);
    expect(placedWithoutSource({ placed, trustNos: new Set(), appNos: new Set(['261']), dealByNo: new Map() })).toEqual([]);
  });
});
