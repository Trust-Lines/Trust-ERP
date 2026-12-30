import { describe, expect, it } from 'vitest';
import { applyPlacements, cleanPlacementCode, notOnBoardYet, pendingPrompts, type Placement } from '@/lib/board/placements';

const pl = (over: Partial<Placement>): Placement => ({
  id: 'p1', dealKind: 'opportunity', dealId: 'd1', decision: 'placed', code: '12P-R', stage: 'installation',
  trustProjectNos: [], installIds: [], note: null, placedBy: null, placedAt: '2026-12-30T00:00:00Z', ...over,
});
type C = { id: string; kind: string; projectNo?: string | null };
const col = (sections: Record<string, C[]>) => ({ sections: Object.entries(sections).map(([key, items]) => ({ key, items })) });

describe('cleanPlacementCode', () => {
  it('normalises the job code', () => {
    expect(cleanPlacementCode(' #12p-w st2 ')).toBe('12P-W-ST2');
    expect(cleanPlacementCode('490')).toBe('490');
    expect(cleanPlacementCode('--')).toBeNull();
    expect(cleanPlacementCode('12/P')).toBeNull();
    expect(cleanPlacementCode(null)).toBeNull();
  });
});

describe('applyPlacements', () => {
  it('one card per job: the four 12P jobs stay four cards, linked cards leave', () => {
    const columns = [col({
      shipped: [{ id: 't1', kind: 'trust', projectNo: 'P12P-R' }, { id: 't2', kind: 'trust', projectNo: '13' }],
      installation: [{ id: 'i1', kind: 'trust', projectNo: '12' }],
      opportunity: [{ id: 'd3', kind: 'opportunity', projectNo: '12' }],
    })];
    const out = applyPlacements<C, ReturnType<typeof col>>(columns, [
      { placement: pl({ id: 'a', dealId: 'd1', code: '12P-R', trustProjectNos: ['p12p-r'], installIds: ['i1'] }), col: 0, item: { id: 'd1', kind: 'opportunity', projectNo: '12P-R' } },
      { placement: pl({ id: 'b', dealId: 'd2', code: '12P-W-ST2' }), col: 0, item: { id: 'd2', kind: 'opportunity', projectNo: '12P-W-ST2' } },
      { placement: pl({ id: 'c', dealId: 'd3', code: '12P-G', stage: 'finalization' }), col: 0, item: { id: 'd3', kind: 'opportunity', projectNo: '12P-G' } },
    ]);
    const s = Object.fromEntries(out[0].sections.map(x => [x.key, x.items.map(i => i.id)]));
    expect(s.shipped).toEqual(['t2']);
    expect(s.installation).toEqual(['d1', 'd2']);
    expect(s.opportunity).toEqual([]);
    expect(columns[0].sections[0].items).toHaveLength(2);   // input untouched
  });
  it('puts a card only in its own column', () => {
    const out = applyPlacements<C, ReturnType<typeof col>>([col({ completed: [] }), col({ completed: [] })],
      [{ placement: pl({ stage: 'completed' }), col: 1, item: { id: 'd1', kind: 'opportunity', projectNo: '490' } }]);
    expect(out[0].sections[0].items).toHaveLength(0);
    expect(out[1].sections[0].items.map(i => i.id)).toEqual(['d1']);
  });
  it('no placements: same columns', () => {
    const columns = [col({ shipped: [] })];
    expect(applyPlacements<C, ReturnType<typeof col>>(columns, [])).toBe(columns);
  });
});

describe('pendingPrompts', () => {
  it('drops deals placed or dismissed', () => {
    const deals = [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }];
    expect(pendingPrompts(deals, [pl({ dealId: 'd1' }), pl({ dealId: 'd2', decision: 'dismissed', code: null, stage: null }), pl({ dealId: 'd3', dealKind: 'potential' })]))
      .toEqual([{ id: 'd3' }]);
  });
});

describe('sortPrompts', () => {
  it('Deal closed first, then branch, then code', async () => {
    const { sortPrompts } = await import('@/components/platform/dashboard/WonDealPrompts');
    const d = (id: string, stage: string, region: string, code: string | null) => ({ id, stage, region, external_project_code: code, title: null, brand: null });
    expect(sortPrompts([
      d('a', 'sales_accepted', 'TLINES_NE', '575'), d('b', 'closed_won', 'TLINES_SE', '273-SE'),
      d('c', 'closed_won', 'TLINES_NE', 'STNE490'), d('e', 'closed_won', 'TLINES_SE', '12P-G'), d('f', 'closed_won', 'TLINES_SE', null),
    ]).map(x => x.id)).toEqual(['c', 'e', 'b', 'f', 'a']);
  });
});

describe('matching by number', () => {
  it('jobKey / sameJob read the number however it is written', async () => {
    const { jobKey, sameJob } = await import('@/lib/board/placements');
    expect(jobKey('STNE490')).toBe('490');
    expect(jobKey('#490')).toBe('490');
    expect(jobKey('STSE 12P-W-ST2')).toBe('12P-W-ST2');
    expect(sameJob('490', '#490')).toBe(true);
    expect(sameJob('12P-R', 'P12P-R')).toBe(false);
    expect(sameJob('12P-W', '#12P-W-ST2')).toBe(false);
    expect(sameJob(null, '')).toBe(false);
  });
  it('guessPlacementStage', async () => {
    const { guessPlacementStage: g } = await import('@/lib/board/placements');
    const today = '2026-12-30';
    expect(g({ dealStage: 'closed_won', today, trust: [{ status: 'DONE' }], installs: [{ status: null, plannedStart: '2026-12-11' }] })).toBe('installation');
    expect(g({ dealStage: 'closed_won', today, trust: [{ status: 'DONE' }], installs: [{ status: null, plannedStart: '2027-01-15' }] })).toBe('ready');
    expect(g({ dealStage: 'closed_won', today, trust: [], installs: [{ status: 'Completed', plannedStart: null }] })).toBe('completed');
    expect(g({ dealStage: 'closed_won', today, trust: [{ status: 'PRE_PROJECT' }], installs: [] })).toBe('finalization');
    expect(g({ dealStage: 'sales_accepted', today, trust: [], installs: [] })).toBe('opportunity');
  });
});

describe('notOnBoardYet', () => {
  const deals = [{ external_project_code: '12P-R' }, { external_project_code: '12P-G' }, { external_project_code: 'STNE575' }, { external_project_code: 'STNE490' }, { external_project_code: null }];
  it('skips deals whose job is an open Trust card (P prefix ignored), keeps the rest', () => {
    expect(notOnBoardYet(deals, ['P12P-R', '575', '1200']).map(d => d.external_project_code)).toEqual(['12P-G', 'STNE490', null]);
  });
});
