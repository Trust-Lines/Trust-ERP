import { describe, expect, it } from 'vitest';
import { splitShipped, withItemKeys } from '@/lib/board/partialShip';
import { cardTimeline, timelineChip } from '@/lib/board/timeline';
import { PAGE_LEGACY_ROLES } from '@/lib/permissions/catalog';

const row = (type: string, pfCode: string | null, status = 'ORDERED') => ({ type, status, pfCode, containerNo: null, containerDate: null });

describe('partial shipment rows', () => {
  it('keys rows by PF code, else type + place', () => {
    const keyed = withItemKeys([row('MILLWORK', 'mkr-466-m01'), row('FURNITURE', null), row('FURNITURE', null), row('CEILING', 'BTM-466-C01')]);
    expect(keyed.map(i => i.key)).toEqual(['pf:MKR-466-M01', 'FURNITURE#1', 'FURNITURE#2', 'pf:BTM-466-C01']);
  });
  it('splits the shipped rows from the rest', () => {
    const keyed = withItemKeys([row('MILLWORK', 'A'), row('CEILING', 'B'), row('IMAGE', null)]);
    const { part, rest } = splitShipped(keyed, ['pf:B', 'IMAGE#1']);
    expect(part.map(i => i.type)).toEqual(['CEILING', 'IMAGE']);
    expect(rest.map(i => i.type)).toEqual(['MILLWORK']);
  });
  it('is a GM / ops switch until set', () => {
    expect(PAGE_LEGACY_ROLES['edit.board_partial_ship']).toEqual(['general_manager', 'ops_manager']);
  });
});

describe('shipped is never late itself', () => {
  const setting = { priority: false, days: {} };
  it('arrives before installation: no warning, even long after the planned leave date', () => {
    const t = cardTimeline({ stage: 'shipped', start: '2026-09-01', installDate: '2027-01-30', stepSince: '2026-12-15', setting }, '2026-12-17');
    expect(t.status).not.toBe('late');
    expect(t.behind).toBe(false);
    expect(t.arrival).toBe('2027-01-14');
  });
  it('arrives after installation: warns about the installation date', () => {
    const t = cardTimeline({ stage: 'shipped', start: '2026-09-01', installDate: '2027-01-05', stepSince: '2026-12-15', setting }, '2026-12-17');
    expect(t.behind).toBe(true);
    expect(t.shortBy).toBe(9);
    expect(timelineChip(t)).toBe('Install date missed · arrives 01/14');
  });
  it('a shipped part counts like Shipped', () => {
    const t = cardTimeline({ stage: 'partial_shipped', start: '2026-09-01', installDate: '2027-01-05', stepSince: '2026-12-15', setting }, '2026-12-17');
    expect(t.arrival).toBe('2027-01-14');
  });
  it('no installation date: never late in Shipped', () => {
    const t = cardTimeline({ stage: 'shipped', start: '2026-01-01', installDate: null, setting }, '2026-12-17');
    expect(t.status).toBe('no_date');
  });
});
