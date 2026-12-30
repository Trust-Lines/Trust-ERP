'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Select } from '@/components/ui/select';
import { HALF_SHORT, periodLabel, yearChoices, type Half } from '@/lib/board/cardYear';
import type { BoardCardItem } from '@/components/platform/dashboard/BranchBoard';

// Dashboard card window → Year (board_card_years, migration 198): which year's project the card is.
// A card from the Trust System shows its year and half from there (changed only in Trust); any other
// card gets it typed in here by the people with "Set the year of dashboard cards" (or a Coordinator).

const NONE = 'none';

export function CardYearField({ item, canEdit }: { item: BoardCardItem; canEdit: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = React.useState(false);
  const p = item.period ?? null;
  const fromTrust = p?.source === 'trust';

  async function save(year: number | null, half: Half | null) {
    setSaving(true);
    try {
      const res = await fetch('/api/tlines-dashboard/year', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ card: { kind: item.kind, id: item.id, projectNo: item.projectNo ?? null }, year, half }),
      });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error ?? 'Could not save the year');
      toast.success(year ? `Year set: ${periodLabel({ year, half })}` : 'Year cleared');
      router.refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save the year'); }
    finally { setSaving(false); }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] text-ui-body">
      <span className="font-medium text-ui-text-secondary">Year:</span>
      {fromTrust || !canEdit ? (
        <>
          <span className="font-semibold">{p ? periodLabel(p) : 'Not set'}</span>
          {fromTrust && <span className="text-[12px] text-ui-text-secondary">from the Trust System</span>}
        </>
      ) : (
        <>
          <Select aria-label="Project year" disabled={saving} className="h-8 w-[120px] text-[13px]"
            value={p ? String(p.year) : NONE}
            options={[{ value: NONE, label: 'Not set' }, ...yearChoices().map(y => ({ value: String(y), label: String(y) }))]}
            onValueChange={v => void save(!v || v === NONE ? null : Number(v), p?.half ?? null)} />
          <Select aria-label="Half of the year" disabled={saving || !p} className="h-8 w-[110px] text-[13px]"
            value={p?.half ?? NONE}
            options={[{ value: NONE, label: 'No half' }, ...(Object.keys(HALF_SHORT) as Half[]).map(h => ({ value: h, label: HALF_SHORT[h] }))]}
            onValueChange={v => p && void save(p.year, v === 'FIRST_HALF' || v === 'SECOND_HALF' ? v : null)} />
        </>
      )}
    </div>
  );
}
