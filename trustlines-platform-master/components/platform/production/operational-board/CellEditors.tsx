'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { TD } from './boardStyles';
import { NoteDot } from './BoardNotes';

// Production Board cell editors (Trust System §7): STD / ETD / RTR / RTD / FTD and CONTAINER DATE
// take a date, PF/USD · PF/TL · INV/USD · INV/TL a number, PAYMENT RULE a rule (pick a used one or
// type a new one), CONTAINER NO one or more containers. The editor sits inside the cell, so the row
// height does not change. Enter or leaving the box saves, Escape cancels, an empty box clears.

export type EditKind = 'date' | 'money' | 'text';

const INPUT = 'h-7 w-full min-w-0 rounded-[4px] border border-[var(--ui-input-border)] bg-ui-input-bg px-1.5 text-[12px] text-ui-heading outline-none focus-visible:outline-2 focus-visible:outline-ui-focus-ring';

/** The value as the editor shows it: a date as YYYY-MM-DD, a number as typed, text as is. */
function toText(kind: EditKind, value: unknown): string {
  if (value == null || value === '') return '';
  if (kind === 'date') return String(value).slice(0, 10);
  return String(value);
}

/** What the editor's text saves as (undefined = not a valid value, nothing is saved). */
export function parseCell(kind: EditKind, text: string): string | number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (kind === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : undefined;
  if (kind === 'money') {
    if (!/\d/.test(t)) return undefined;
    const n = Number(t.replace(/[^0-9.,-]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : undefined;
  }
  return t;
}

export function EditableCell({ kind, value, display, editable, label, suggestions, className, onSave, note, data }: {
  note?: string | null; data?: Record<string, string>;
  kind: EditKind; value: unknown; display: React.ReactNode; editable: boolean; label: string;
  /** PAYMENT RULE: the rules already used on the board, offered while typing. */
  suggestions?: string[];
  className?: string;
  onSave: (value: string | number | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const id = useId();
  const listId = suggestions ? `cell-list-${id}` : undefined;
  const start = () => { if (!editable) return; setText(toText(kind, value)); setEditing(true); };
  function commit() {
    setEditing(false);
    const next = parseCell(kind, text);
    if (next === undefined) return;
    const cur = parseCell(kind, toText(kind, value));
    if (next === cur) return;
    onSave(next);
  }
  return (
    <td {...data} className={cn(TD, 'relative', editing && 'overflow-visible px-1 py-1', editable && !editing && 'cursor-pointer hover:bg-ui-hover-bg', className)}
      tabIndex={editable && !editing ? 0 : undefined}
      aria-label={editable && !editing ? `${label}: ${toText(kind, value) || 'empty'} — click to edit` : undefined}
      onClick={editing ? undefined : start}
      onKeyDown={editing ? undefined : e => { if (e.key === 'Enter') { e.preventDefault(); start(); } }}>
      {editing ? (
        <span className="flex items-center gap-1">
          <input autoFocus aria-label={label} value={text} list={listId}
            type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'money' ? 'decimal' : undefined}
            onChange={e => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={e => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); }
            }}
            className={INPUT} />
          {kind === 'date' && (
            <button type="button" aria-label={`Clear ${label}`} title="Clear"
              onMouseDown={e => { e.preventDefault(); setText(''); }}
              className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent text-ui-text-secondary hover:bg-ui-hover-bg">
              <X size={14} aria-hidden />
            </button>
          )}
          {listId && <datalist id={listId}>{suggestions!.map(s => <option key={s} value={s} />)}</datalist>}
        </span>
      ) : display}
      {note && !editing && <NoteDot text={note} />}
    </td>
  );
}

// ── CONTAINER NO ─────────────────────────────────────────────────────────────────────────────
const BASE_CONTAINERS = Array.from({ length: 20 }, (_, i) => `CONTAINER ${i + 1}`);

/** "23" → "CONTAINER 23"; anything else is kept (upper case). */
export function normalizeContainer(name: string): string {
  const t = name.trim().replace(/\s+/g, ' ');
  if (!t) return '';
  return /^\d+$/.test(t) ? `CONTAINER ${Number(t)}` : t.toUpperCase();
}
export const splitContainers = (v: string | null | undefined) =>
  (v ?? '').split(',').map(normalizeContainer).filter(Boolean);

/** CONTAINER 1…20 first, then every other name already used on the board (A→Z, numbers in order). */
export function containerOptions(used: Iterable<string | null | undefined>): string[] {
  const set = new Set(BASE_CONTAINERS);
  for (const v of used) for (const n of splitContainers(v)) set.add(n);
  const num = (s: string) => Number(s.match(/^CONTAINER (\d+)$/)?.[1] ?? NaN);
  return [...set].sort((a, b) => {
    const na = num(a), nb = num(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    if (!Number.isNaN(na)) return -1;
    if (!Number.isNaN(nb)) return 1;
    return a.localeCompare(b);
  });
}

export function ContainerPicker({ rect, current, options, onSave, onClose }: {
  rect: DOMRect; current: string | null | undefined; options: string[];
  onSave: (value: string | null) => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState<string[]>(() => splitContainers(current));
  const [query, setQuery] = useState('');
  const anchor = useMemo(() => ({ getBoundingClientRect: () => rect }), [rect]);
  useEffect(() => {
    const onScroll = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('[data-board-popup]'))) onClose(); };
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [onClose]);
  const typed = normalizeContainer(query);
  const shown = options.filter(o => !query.trim() || o.includes(typed) || o.toLowerCase().includes(query.trim().toLowerCase()));
  const all = [...new Set([...picked.filter(p => !options.includes(p)), ...shown])];
  const toggle = (n: string) => setPicked(p => (p.includes(n) ? p.filter(x => x !== n) : [...p, n]));
  function save() {
    const value = picked.join(', ');
    if (value !== splitContainers(current).join(', ')) onSave(value || null);
    onClose();
  }
  return (
    <Popover open onOpenChange={o => { if (!o) onClose(); }}>
      <PopoverContent data-board-popup backdrop aria-label="Container" anchor={anchor} align="start" sideOffset={2}
        className="gap-0 overflow-hidden p-0" style={{ width: Math.max(240, rect.width) }}>
        <div className="border-b border-ui-divider p-2">
          <input autoFocus aria-label="Container" placeholder="Type a container or a number..." value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (typed) { if (!picked.includes(typed)) setPicked(p => [...p, typed]); setQuery(''); } else save();
              }
              if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
            }}
            className="h-8 w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2.5 text-[13px] text-ui-heading outline-none placeholder:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-ui-focus-ring" />
        </div>
        <div className="max-h-[260px] overflow-y-auto py-1" role="listbox" aria-multiselectable>
          {typed && !all.includes(typed) && (
            <button type="button" onClick={() => { setPicked(p => [...p, typed]); setQuery(''); }}
              className="flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-3 py-1.5 text-left text-[13px] text-[var(--color-secondary-700)] hover:bg-ui-hover-bg">
              + Add &quot;{typed}&quot;
            </button>
          )}
          {all.map(n => (
            <label key={n} role="option" aria-selected={picked.includes(n)}
              className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[13px] text-ui-body hover:bg-ui-hover-bg">
              <Checkbox checked={picked.includes(n)} onCheckedChange={() => toggle(n)} aria-label={n} />
              {n}
            </label>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-ui-divider p-2">
          <Button size="xs" variant="secondary" onClick={() => setPicked([])} disabled={!picked.length}>Clear</Button>
          <Button size="xs" onClick={save}>Save</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
