import { describe, it, expect } from 'vitest';
import { installStage, itemsLeft, itemsOf, typesOnSite, typeKey } from '@/lib/installations/split';
import { candidateTypes, plannedRowFor } from '@/lib/installations/fromBoard';

const items = [
  { type: 'MILLWORK', status: 'ORDERED' }, { type: 'SHELVING', status: 'READY' },
  { type: 'Ceiling', status: 'TO_ORDER' }, { type: 'IMAGE', status: 'ORDERED' },
];

describe('installation ↔ dashboard split', () => {
  it('moves only once the installation is marked started', () => {
    expect(installStage({ project_no: '#1', status: null })).toBeNull();
    expect(installStage({ project_no: '#1', status: 'Not Started' })).toBeNull();
    expect(installStage({ project_no: '#1', status: 'In Progress' })).toBe('installation');
    expect(installStage({ project_no: '#1', status: 'On Hold' })).toBe('installation');
    expect(installStage({ project_no: '#1', status: 'Completed' })).toBe('completed');
    expect(installStage({ project_no: '#1', status: 'In Progress', deleted_at: '2026-12-01' })).toBeNull();
  });
  it('takes only the picked types off the project card', () => {
    const site = typesOnSite([{ project_no: '#492', status: 'In Progress', types: ['MILLWORK', 'SHELVING'] }]).get('492');
    expect(itemsLeft(items, site).map(i => typeKey(i.type))).toEqual(['CEILING', 'IMAGE']);
    expect(itemsOf(items, ['MILLWORK', 'SHELVING']).map(i => i.type)).toEqual(['MILLWORK', 'SHELVING']);
  });
  it('a row without types takes the whole project; planned rows take nothing', () => {
    const map = typesOnSite([
      { project_no: '#12PG', status: 'In Progress', types: null },
      { project_no: '#480 STG 1', status: 'Not Started', types: ['MILLWORK'] },
    ]);
    expect(map.get('12')?.all).toBe(true);
    expect(itemsLeft(items, map.get('12'))).toEqual([]);
    expect(map.has('480')).toBe(false);
    expect(itemsOf(items, null)).toHaveLength(4);
  });
  it('lists a project’s types and marks those at installation', () => {
    const t = candidateTypes({ items: items as never }, new Set(['MILLWORK']));
    expect(t.map(x => [x.key, x.onSite])).toEqual([['MILLWORK', true], ['SHELVING', false], ['CEILING', false], ['IMAGE', false]]);
  });
  it('uses the number’s not-started plan row, never a started or trashed one', () => {
    const rows = [
      { id: 'a', project_no: '#492', status: 'In Progress', planned_start: '2026-11-01' },
      { id: 'b', project_no: '#492', status: null, planned_start: '2026-12-15' },
      { id: 'c', project_no: '#492', status: null, planned_start: '2026-12-01', deleted_at: '2026-12-02' },
    ];
    expect(plannedRowFor(rows, '492')?.id).toBe('b');
  });
});
