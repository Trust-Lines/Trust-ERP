'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { TD } from './boardStyles';
import { formatMultiplier } from '@/lib/production/multiplier';

/**
 * A number cell merged over a type group (PO / USD, MULTIPLIER — one value per type, Trust System).
 * Click to type a new value; Enter or leaving the box saves, Escape cancels, empty clears it.
 */
export function NumberCell({ display, value, rowSpan, editable, label, onSave, className }: {
  display: string; value: number | null; rowSpan?: number; editable: boolean; label: string;
  onSave: (value: number | null) => Promise<void>; className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const start = () => { if (!editable || busy) return; setText(value == null ? '' : String(value)); setEditing(true); };
  async function commit() {
    setEditing(false);
    const t = text.trim().replace(/[^0-9.,-]/g, '').replace(',', '.');
    const next = t === '' ? null : Number(t);
    if (next !== null && !Number.isFinite(next)) return;
    if (next === value) return;
    setBusy(true);
    try { await onSave(next); } catch { /* the caller shows the error */ } finally { setBusy(false); }
  }
  return (
    <td rowSpan={rowSpan}
      className={cn(TD, 'font-mono font-semibold text-[var(--color-secondary-700)] dark:text-ui-heading', editable && !editing && 'cursor-pointer hover:bg-ui-hover-bg', busy && 'opacity-60', className)}
      tabIndex={editable && !editing ? 0 : undefined}
      aria-label={editable ? `${label}: ${display || 'empty'} — click to edit` : undefined}
      onClick={editing ? undefined : start}
      onKeyDown={editing ? undefined : e => { if (e.key === 'Enter') { e.preventDefault(); start(); } }}>
      {editing ? (
        <input
          autoFocus inputMode="decimal" aria-label={label} value={text}
          onChange={e => setText(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(false); }}
          className="w-full rounded-[4px] border border-ui-divider bg-ui-page-bg px-1.5 py-1 text-[12px] outline-none focus-visible:outline-2 focus-visible:outline-ui-focus-ring"
        />
      ) : display}
    </td>
  );
}

/** The TOTAL row's MULTIPLIER: a chip like the money totals, typed in by hand (Trust System). */
export function NumberChip({ value, editable, label, onSave }: {
  value: number | null; editable: boolean; label: string; onSave: (value: number | null) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  async function commit() {
    setEditing(false);
    const t = text.trim().replace(',', '.');
    const next = t === '' ? null : Number(t);
    if ((next !== null && !Number.isFinite(next)) || next === value) return;
    try { await onSave(next); } catch { /* the caller shows the error */ }
  }
  if (editing) {
    return (
      <input autoFocus inputMode="decimal" aria-label={label} value={text} onChange={e => setText(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(false); }}
        className="w-[80px] rounded-[4px] border border-ui-divider bg-ui-page-bg px-1.5 py-1 text-[12px] outline-none focus-visible:outline-2 focus-visible:outline-ui-focus-ring" />
    );
  }
  const shown = formatMultiplier(value);
  return (
    <button type="button" disabled={!editable} aria-label={`${label}: ${shown || 'empty'}`}
      onClick={() => { setText(value == null ? '' : String(value)); setEditing(true); }}
      className={cn('inline-flex min-w-[70px] items-center justify-center whitespace-nowrap rounded-[4px] border-0 bg-ui-page-bg py-1 pl-2.5 pr-2 font-mono text-[12px] font-semibold leading-4 text-[var(--color-secondary-700)] dark:text-ui-heading',
        editable ? 'cursor-pointer hover:brightness-95' : 'cursor-default')}>
      {shown || (editable ? '—' : '')}
    </button>
  );
}
