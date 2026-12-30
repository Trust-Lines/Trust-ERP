'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isoDateToDMY } from '@/lib/formatters';
import { OPPORTUNITY_STAGE_LABEL } from '@/lib/marketing/classification';

// Deal pop-up: what ClickUp says differently (clickup_conflicts, migration 167). ClickUp changed a
// field that was also changed here, so the live sync left ours alone; or ClickUp's Status OP moved
// the deal to another stage. Take ClickUp's value, or keep ours. Hidden when there is nothing.

interface Row { column: string; clickup: unknown; ours: unknown; at: string; note: string | null }

const LABEL: Record<string, string> = {
  title: 'Name', brand: 'Brand', external_stage_label: 'Status OP', external_project_code: 'Project #', estimated_value: 'Deal size',
  deposit: 'Deposit', payment_raw: 'Payment', targeted: 'Targeted', to_do_raw: 'To do', request_raw: 'Request',
  direct_contact_raw: 'Direct contact', project_type_raw: 'Project type', industry_raw: 'Industry', state: 'State',
  formatted_address: 'Address', source_raw_label: 'Source', tags: 'Tags', deadline: 'Due date', due_date: 'Due date',
  date_done: 'Date done', stage: 'Stage', kind: 'Potential → Opportunity',
};

function show(column: string, v: unknown): string {
  if (v == null || v === '') return '—';
  if (column === 'stage' && typeof v === 'string') return OPPORTUNITY_STAGE_LABEL[v as keyof typeof OPPORTUNITY_STAGE_LABEL] ?? v;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return isoDateToDMY(v.slice(0, 10)) ?? v;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.map(x => (typeof x === 'object' && x && 'name' in x ? String((x as { name: unknown }).name) : String(x))).join(', ') || '—';
  return String(v);
}

export function ClickUpConflicts({ kind, id, canEdit, onChanged }: { kind: 'opportunity' | 'potential'; id: string; canEdit: boolean; onChanged: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await fetch(`/api/clickup/conflicts?kind=${kind}&id=${id}`).catch(() => null);
    const b = res?.ok ? await res.json().catch(() => null) as { conflicts?: Row[] } | null : null;
    setRows(b?.conflicts ?? []);
  }, [kind, id]);
  useEffect(() => { void load(); }, [load]);

  async function act(column: string, action: 'take' | 'keep') {
    setBusy(column);
    try {
      const res = await fetch('/api/clickup/conflicts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, id, column, action }),
      });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error ?? 'Could not save');
      toast.success(action === 'take' ? 'Took ClickUp’s value' : 'Kept ours');
      await load();
      if (action === 'take') onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(null); }
  }

  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-2 rounded-[8px] border px-4 py-3" style={{ background: 'var(--status-t7-bg)', borderColor: 'var(--status-t7-fg)', color: 'var(--status-t7-fg)' }}>
      <p className="m-0 flex items-center gap-2 text-[13px] font-semibold"><RefreshCw size={14} aria-hidden /> ClickUp says something else</p>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {rows.map(r => (
          <li key={r.column} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
            <span className="min-w-[110px] font-semibold">{LABEL[r.column] ?? r.column}</span>
            {r.column === 'kind'
              ? <span>{r.note}</span>
              : <span>ClickUp: <b>{show(r.column, r.clickup)}</b> · here: <b>{show(r.column, r.ours)}</b>{r.note ? ` · ${r.note}` : ''}</span>}
            <span className="text-[11px] opacity-80">{isoDateToDMY(r.at.slice(0, 10))}</span>
            {canEdit && (
              <span className="ml-auto flex gap-1.5">
                {r.column !== 'kind' && (
                  <Button size="sm" variant="outline" disabled={busy === r.column} onClick={() => void act(r.column, 'take')}>Take ClickUp’s</Button>
                )}
                <Button size="sm" variant="outline" disabled={busy === r.column} onClick={() => void act(r.column, 'keep')}>{r.column === 'kind' ? 'Dismiss' : 'Keep ours'}</Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
