import { describe, expect, it } from 'vitest';
import {
  baseProjectNo, compareProjectNo, mergeDesignRows, normalizeProjectNo, regionFromProjectNo, type DesignRecord, type SystemProject,
} from '@/lib/design/designProjects';
import { designPatch } from '@/lib/design/projectsApi';
import { parseDesignFolder } from '@/lib/design/serverFolders';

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
    expect(rows.map(r => r.key)).toEqual(['STNW529', 'STNE560']);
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

describe('Design server folders', () => {
  const ROOT = '/TRUSTLINES/TRUST LINES DS/Design/T LINES';
  it('reads line, region, state and number from the path', () => {
    const f = parseDesignFolder(`${ROOT}/1-Store Maker/T Lines NE Projects/Under Working/Individiuals/309-N Broad St, Connecticut, USA`, ROOT);
    expect(f).toMatchObject({ serviceLine: 'store_maker', region: 'TLINES_NE', state: 'working', client: null, code: 'STNE 309', title: 'N Broad St, Connecticut, USA' });
    const c = parseDesignFolder(`${ROOT}/3-Design & Build/T Lines SE Projects/Done/Clients/RAMS/DSSE540-Duluth, GA`, ROOT);
    expect(c).toMatchObject({ serviceLine: 'design_build', state: 'done', client: 'RAMS', code: 'DSSE 540', title: 'Duluth, GA' });
    expect(parseDesignFolder(`${ROOT}/1-Store Maker/T Lines CVW Projects/Under Working/Individiuals/522,New Britain`, ROOT)?.code).toBe('STW 522');
  });
  it('skips tree levels and inner folders', () => {
    expect(parseDesignFolder(`${ROOT}/1-Store Maker/T Lines NE Projects/Under Working`, ROOT)).toBeNull();
    expect(parseDesignFolder(`${ROOT}/1-Store Maker/T Lines NE Projects/Under Working/Individiuals/309-X/1-Plan Layout`, ROOT)).toBeNull();
  });
  it('joins a folder to every stage of its project number, and lists the rest as pre-sale', () => {
    const f1 = parseDesignFolder(`${ROOT}/1-Store Maker/T Lines NE Projects/Under Working/Individiuals/417-Store`, ROOT)!;
    const f2 = parseDesignFolder(`${ROOT}/1-Store Maker/T Lines NE Projects/Under Working/Individiuals/600-New one`, ROOT)!;
    const f3 = parseDesignFolder(`${ROOT}/1-Store Maker/T Lines NE Projects/Deal Missed/Individiuals/601-Lost`, ROOT)!;
    expect(baseProjectNo('STNE 417-STG2')).toBe('STNE417');
    const rows = mergeDesignRows([project('a', 'STNE 417'), project('b', 'STNE 417-STG2')], [], [f1, f2, f3]);
    expect(rows.filter(r => r.folderPath === f1.path)).toHaveLength(2);
    expect(rows.find(r => r.key === 'STNE600')).toMatchObject({ projectId: null, stage: 'working_on_it', name: 'New one' });
    expect(rows.find(r => r.key === 'STNE601')?.stage).toBe('deal_missed');
  });
});

describe('Design server template leftovers', () => {
  const ROOT = '/R';
  it('are not projects', () => {
    for (const n of ['ST', 'ST - Copy', '1-Plan Layout', '7-Branding Requirements']) {
      expect(parseDesignFolder(`${ROOT}/1-Store Maker/T Lines NE Projects/Under Working/Individiuals/${n}`, ROOT)).toBeNull();
    }
  });
});

describe('folders linked by hand', () => {
  const ROOT = '/R';
  const f600 = parseDesignFolder(`${ROOT}/1-Store Maker/T Lines NE Projects/Under Working/Individiuals/600-New one`, ROOT)!;
  const f417 = parseDesignFolder(`${ROOT}/1-Store Maker/T Lines NE Projects/Under Working/Individiuals/417-Store`, ROOT)!;
  it('uses the picked folder and drops it from the folder-only rows', () => {
    const rows = mergeDesignRows([project('a', 'STNE 999')], [design('d', 'STNE 999', { project_id: 'a', dropbox_folder_path: f600.path })], [f600]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ projectId: 'a', folderPath: f600.path, folderLinked: true });
  });
  it('keeps a picked old-layout folder the scan does not parse', () => {
    const [r] = mergeDesignRows([project('a', 'STW 1150')], [design('d', 'STW 1150', { project_id: 'a', dropbox_folder_path: '/Old/1150-Marysville' })]);
    expect(r).toMatchObject({ folderPath: '/Old/1150-Marysville', folderLinked: true });
  });
  it('"No folder" wins over the number match', () => {
    const [r] = mergeDesignRows([project('a', 'STNE 417')], [design('d', 'STNE 417', { project_id: 'a', no_folder: true })], [f417]);
    expect(r).toMatchObject({ folderPath: null, noFolder: true });
  });
});

describe('Folder matching archive', () => {
  it('marks an archived design', () => {
    const [r] = mergeDesignRows([project('a', 'STSE 460')], [design('d', 'STSE 460', { project_id: 'a', archived_at: '2026-12-28T12:00:00Z' })]);
    expect(r.archived).toBe(true);
    expect(mergeDesignRows([project('b', 'STSE 461')], [])[0].archived).toBe(false);
  });
});
