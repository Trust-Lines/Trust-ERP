import { describe, it, expect } from 'vitest';
import { installStage, itemsLeft, itemsOf, siteFor, typesOnSite, typeKey } from '@/lib/installations/split';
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
    const site = siteFor(typesOnSite([{ project_no: '#492', status: 'In Progress', types: ['MILLWORK', 'SHELVING'] }]), '492');
    expect(itemsLeft(items, site).map(i => typeKey(i.type))).toEqual(['CEILING', 'IMAGE']);
    expect(itemsOf(items, ['MILLWORK', 'SHELVING']).map(i => i.type)).toEqual(['MILLWORK', 'SHELVING']);
  });
  it('a row without types takes the whole project; planned rows take nothing', () => {
    const map = typesOnSite([
      { project_no: '#12PG', status: 'In Progress', types: null },
      { project_no: '#480 STG 1', status: 'Not Started', types: ['MILLWORK'] },
    ]);
    expect(siteFor(map, 'P-12R')?.all).toBe(true);
    expect(itemsLeft(items, siteFor(map, 'P-12R'))).toEqual([]);
    expect(siteFor(map, '480')).toBeUndefined();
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
  it('keeps two Trust projects with the same digits apart ("417" and "417-STG2")', () => {
    const map = typesOnSite([{ project_no: '#417-STG2', status: 'In Progress', types: ['SHELVING'] }], ['417', '417-STG2']);
    expect(siteFor(map, '417-STG2')?.types.has('SHELVING')).toBe(true);
    expect(siteFor(map, '417')).toBeUndefined();
    const rows = [{ id: 'x', project_no: '#417-STG1', status: null, planned_start: '2027-01-01' }];
    expect(plannedRowFor(rows, '417-STG2', true)).toBeNull();   // another stage's plan row isn't this one's
    expect(plannedRowFor(rows, '417', false)?.id).toBe('x');
  });
});
