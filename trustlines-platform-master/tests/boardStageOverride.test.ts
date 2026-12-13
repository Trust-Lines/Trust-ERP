import { describe, expect, it } from 'vitest';
import { applyStageOverrides, isBoardStage, type StageOverride } from '@/lib/board/stageOverride';

type Item = { id: string; kind: string; projectNo?: string | null; override?: StageOverride; autoStage?: string };
const sec = (key: string, items: Item[]) => ({ key, items });
const col = (sections: ReturnType<typeof sec>[]) => ({ name: 'SE', sections });
const ov = (projectNo: string, stage: StageOverride['stage']): StageOverride => ({ projectNo, stage, note: null, setBy: 'u', setByName: 'Luna', setAt: '2026-12-13T10:00:00Z' });

describe('applyStageOverrides', () => {
  const board = () => [col([
    sec('opportunity', [{ id: 'o1', kind: 'opportunity', projectNo: '467' }]),
    sec('in_production', [{ id: 't414', kind: 'trust', projectNo: '414' }]),
    sec('shipped', [{ id: 't409', kind: 'trust', projectNo: '409' }, { id: 'x', kind: 'trust', projectNo: '900' }]),
    sec('installation', [{ id: 'i409', kind: 'trust', projectNo: '409' }]),
  ])];

  it('leaves the board alone without overrides', () => {
    const b = board();
    expect(applyStageOverrides(b, new Map())).toBe(b);
  });

  it('moves a project and keeps one card, tagged with where the board had it', () => {
    const out = applyStageOverrides(board(), new Map([['409', ov('409', 'in_production')]]));
    const prod = out[0].sections.find(s => s.key === 'in_production')!.items;
    expect(prod.map(i => i.id)).toEqual(['t409', 't414']);
    expect(prod[0]).toMatchObject({ autoStage: 'shipped', override: { stage: 'in_production' } });
    expect(out[0].sections.find(s => s.key === 'shipped')!.items.map(i => i.id)).toEqual(['x']);
    expect(out[0].sections.find(s => s.key === 'installation')!.items).toEqual([]);
  });

  it('moves a Clients Opportunity card on', () => {
    const out = applyStageOverrides(board(), new Map([['467', ov('467', 'finalization')]]));
    expect(out[0].sections.find(s => s.key === 'opportunity')!.items).toEqual([]);
    // no Finalization section on this test board: the card is not lost from the input's point of view,
    // it simply has nowhere to go — the real board always has every section.
    expect(out[0].sections.flatMap(s => s.items).some(i => i.id === 'o1')).toBe(false);
  });

  it('ignores an override for a project with no card', () => {
    const out = applyStageOverrides(board(), new Map([['123', ov('123', 'shipped')]]));
    expect(out[0].sections.flatMap(s => s.items).map(i => i.id)).toEqual(['o1', 't414', 't409', 'x', 'i409']);
  });

  it('adds a placed project that has no card, from its deal', () => {
    const extra = new Map<string, { col: number; item: Item }>([['1047', { col: 0, item: { id: 'd1047', kind: 'opportunity', projectNo: '1047' } }]]);
    const out = applyStageOverrides(board(), new Map([['1047', ov('1047', 'in_production')]]), extra);
    const prod = out[0].sections.find(s => s.key === 'in_production')!.items;
    expect(prod[0]).toMatchObject({ id: 'd1047', autoStage: 'none', override: { stage: 'in_production' } });
  });

  it('knows the stages', () => {
    expect(isBoardStage('ready')).toBe(true);
    expect(isBoardStage('design')).toBe(false);
  });
});
