import { describe, expect, it } from 'vitest';
import { pmColumns } from '@/components/platform/dashboard/BranchBoardControls';
import type { BoardColumn } from '@/components/platform/dashboard/BranchBoard';

const card = (id: string, pm: string | null) => ({ id, pm }) as unknown as never;
const cols = [{ regionCode: 'finalization', title: 'Finalization', logoSrc: '', logoCode: '', headerColor: '', sections: [
  { key: 'finalization', label: '', accent: '', bg: '', items: [card('a', 'u2'), card('b', null)] },
] }] as unknown as BoardColumn[];
const names: Record<string, string> = { me: 'Zed', u2: 'Amy', u3: 'Bob' };

describe('Trust Lines PM columns', () => {
  it('puts the viewer first and shows every Trust Lines PM, even with no card', () => {
    const out = pmColumns(cols, i => (i as unknown as { pm: string | null }).pm, id => names[id], 'Trust Lines PM', { always: ['me', 'u2', 'u3'], first: 'me' });
    expect(out.map(c => c.title)).toEqual(['Zed', 'Amy', 'Bob', 'Unassigned']);
    expect(out[0].sections[0].items).toHaveLength(0);
  });
});
