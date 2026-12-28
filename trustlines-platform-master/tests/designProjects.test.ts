import { describe, expect, it } from 'vitest';
import {
  compareProjectNo, mergeDesignRows, normalizeProjectNo, regionFromProjectNo, type DesignRecord, type SystemProject,
} from '@/lib/design/designProjects';
import { designPatch } from '@/lib/design/projectsApi';

const project = (id: string, code: string): SystemProject => ({
  id, code, name: `${code} Store`, region: 'TLINES_NW', brand: 'Brand', address: 'Addr', categories: ['Millwork'], created_at: '2026-12-01',
});
const design = (id: string, no: string, extra: Partial<DesignRecord> = {}): DesignRecord => ({
  id, project_no: no, project_id: null, name: null, brand: null, region: null, project_type: null, store_type: null,
  stage: 'working_on_it', stage_changed_at: '2026-12-20T10:00:00Z', designer_ids: [], design_status: null, todo: null,
  contact: null, notes: null, created_at: '2026-12-20', ...extra,
});

describe('design project numbers', () => {
  it('matches ClickUp numbers to system codes', () => {
    expect(normalizeProjectNo('STNW 529')).toBe('STNW529');
    expect(normalizeProjectNo('stnw-529')).toBe('STNW529');
  });
  it('reads the region from the prefix', () => {
    expect(regionFromProjectNo('STNE522')).toBe('TLINES_NE');
    expect(regionFromProjectNo('DSSE O-3')).toBe('TLINES_SE');
    expect(regionFromProjectNo('STW 1150')).toBe('CVW');
    expect(regionFromProjectNo('330-EXT2')).toBeNull();
  });
  it('orders numbers numerically', () => {
    expect(['STNE 99', 'STNW 529', 'STNE 417'].sort(compareProjectNo)).toEqual(['STNE 99', 'STNE 417', 'STNW 529']);
  });
});

describe('mergeDesignRows', () => {
  it('lists every project once, with its design matched by id or number', () => {
    const rows = mergeDesignRows(
      [project('p1', 'STNW 529'), project('p2', 'STSE 500'), project('p3', 'STNE 417')],
      [design('d1', 'STNW529'), design('d2', 'X', { project_id: 'p2', stage: 'waiting_client' })],
    );
    expect(rows).toHaveLength(3);
    expect(rows.find(r => r.projectId === 'p1')?.designId).toBe('d1');
    expect(rows.find(r => r.projectId === 'p2')?.stage).toBe('waiting_client');
    // No design yet: the deal is won.
    expect(rows.find(r => r.projectId === 'p3')).toMatchObject({ designId: null, stage: 'deal_closed' });
  });
  it('does not repeat the address as the brand', () => {
    const [r] = mergeDesignRows([{ ...project('p1', 'STW 1188'), brand: 'Tempe, 475 W Guadalupe Rd', address: 'Tempe, 475 W Guadalupe Rd' }], []);
    expect(r.brand).toBeNull();
  });
  it('adds pre-sale designs and drops ones whose project is gone', () => {
    const rows = mergeDesignRows([project('p1', 'STNW 529')], [
      design('d1', 'STNE 560'), design('d2', 'STSE 1', { project_id: 'archived' }),
    ]);
    expect(rows.map(r => r.key)).toEqual(['p:p1', 'd:d1']);
    expect(rows[1]).toMatchObject({ projectId: null, region: 'TLINES_NE' });
  });
});

describe('designPatch', () => {
  it('keeps only known choices and rejects bad stages', () => {
    expect(designPatch({ region: 'TLINES_NE', project_type: 'Nope', notes: '  hi ' }).patch)
      .toEqual({ region: 'TLINES_NE', project_type: null, notes: 'hi' });
    expect(designPatch({ stage: 'done' }).error).toBe('Unknown stage');
    expect(designPatch({ designer_ids: ['x'] }).error).toBe('Bad designer list');
  });
});
