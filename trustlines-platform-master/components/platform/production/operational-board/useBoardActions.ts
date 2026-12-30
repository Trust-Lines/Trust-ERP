'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { PItem, PProject, PSection } from '@/lib/production/boardModel';
import { FIELD, type EditKind, type OpenMenu } from './StatusCells';
import { useBoardConfig } from './boardConfig';

/** snake_case field → the PItem key the board reads it from. */
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
/** One undo step: each row's values before the change (Trust System: Ctrl+Z, last 3 changes). */
export interface UndoStep { label: string; rows: { id: string; body: Record<string, unknown> }[] }
export const UNDO_LIMIT = 3;
function sameValue(a: unknown, b: unknown): boolean {
  if (a == null || a === '') return b == null || b === '';
  if (typeof a === 'object' || typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b ?? null);
  const na = Number(a), nb = Number(b);
  if (b != null && b !== '' && Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
  return String(a) === String(b ?? '');
}
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

export interface TypeGroupRef { type: string; projectId: string | null; caseId: string | null; customTypeCode: string | null }

/**
 * The board's writes: row edits, status changes, adding / deleting rows and deleting a project.
 * Picked values show at once (`view`) until the reloaded board (`onSaved`) has them.
 */
export function useBoardActions({ sections, canStatus, onSaved }: {
  sections: PSection[]; canStatus: boolean; onSaved?: () => void;
}) {
  const { itemUrl, itemsUrl } = useBoardConfig();
  // Picked values show at once, until the reloaded board has them.
  const [pending, setPending] = useState<Record<string, Partial<PItem>>>({});
  useEffect(() => { setPending({}); }, [sections]);
  const view = (it: PItem): PItem => (it.id && pending[it.id] ? { ...it, ...pending[it.id] } : it);
  // Every row by id, to know the values before a change (undo).
  const byId = useMemo(() => new Map(sections.flatMap(s => s.projects.flatMap(p => p.items ?? [])).filter(i => i.id).map(i => [i.id!, i])), [sections]);
  const pendingRef = useRef(pending);
  useEffect(() => { pendingRef.current = pending; }, [pending]);
  const before = useCallback((id: string, body: Record<string, unknown>): Record<string, unknown> => {
    const it = { ...byId.get(id), ...pendingRef.current[id] } as Record<string, unknown>;
    return Object.fromEntries(Object.keys(body).map(k => [k, it[camel(k)] ?? null]));
  }, [byId]);
  const history = useRef<UndoStep[]>([]);
  const record = (label: string, rows: UndoStep['rows']) => {
    if (!rows.length) return;
    history.current = [...history.current, { label, rows }].slice(-UNDO_LIMIT);
  };
  const show = (body: Record<string, unknown>) => Object.fromEntries(Object.entries(body).map(([k, v]) => [camel(k), v])) as Partial<PItem>;

  /** PATCH one row; the reloaded board shows what the server saved (PF code included). */
  async function patchItem(id: string, body: Record<string, unknown>, shown?: Partial<PItem>, opts: { undo?: boolean } = {}) {
    const prev = before(id, body);
    if (shown) setPending(p => ({ ...p, [id]: { ...p[id], ...shown } }));
    const res = await fetch(itemUrl(id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const b = await res?.json().catch(() => ({}));
    onSaved?.();
    if (!res?.ok) { const msg = b?.error ?? 'Could not save'; toast.error(msg); throw new Error(msg); }
    if (opts.undo !== false) record('change', [{ id, body: prev }]);
  }

  /**
   * The same change on several rows (PO for a type, a dragged range): one row after another,
   * never in parallel (PF codes are numbered as rows change), one reload, one undo step.
   */
  async function patchMany(ids: string[], body: Record<string, unknown>, label = 'change', opts: { undo?: boolean } = {}): Promise<number> {
    // Rows that already hold the value are left alone.
    ids = ids.filter(id => { const b = before(id, body); return Object.entries(body).some(([k, v]) => !sameValue(b[k], v)); });
    if (!ids.length) return 0;
    const prevs = ids.map(id => ({ id, body: before(id, body) }));
    setPending(p => ({ ...p, ...Object.fromEntries(ids.map(id => [id, { ...p[id], ...show(body) }])) }));
    const done: UndoStep['rows'] = [];
    let failed = 0;
    let why: string | null = null;
    for (const [i, id] of ids.entries()) {
      const res = await fetch(itemUrl(id), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      }).catch(() => null);
      if (res?.ok) { done.push(prevs[i]); continue; }
      failed++;
      why ??= ((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? null;
    }
    if (failed) toast.error(failed === ids.length ? (why ?? 'Could not save') : `${failed} of ${ids.length} rows could not be saved${why ? ` — ${why}` : ''}`);
    if (opts.undo !== false) record(label, done);
    onSaved?.();
    return failed;
  }

  /** Ctrl+Z / Cmd+Z: put back the rows of the last change (each row its own values). */
  async function undo() {
    const step = history.current.pop();
    if (!step) { toast('Nothing to undo'); return; }
    let failed = 0;
    for (const r of step.rows) {
      setPending(p => ({ ...p, [r.id]: { ...p[r.id], ...show(r.body) } }));
      const res = await fetch(itemUrl(r.id), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r.body),
      }).catch(() => null);
      if (!res?.ok) failed++;
    }
    onSaved?.();
    if (failed) toast.error('Could not undo the last change');
    else toast.success(step.rows.length > 1 ? `Undone (${step.rows.length} rows)` : 'Undone');
  }
  const undoRef = useRef(undo);
  useEffect(() => { undoRef.current = undo; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      // While typing, the browser's own undo works; with a dialog open, nothing happens.
      if (isTyping(e.target) || document.querySelector('[data-slot=modal], [data-slot=confirm-modal]')) return;
      e.preventDefault();
      void undoRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const pickVendor = (item: PItem, v: { id: string; code: string | null; name: string } | null) =>
    patchItem(item.id!, { vendor_id: v?.id ?? null }, { vendorId: v?.id ?? null, vendor: v ? { code: v.code, name: v.name } : null }).catch(() => {});
  const pickOrderType = (item: PItem, name: string | null) =>
    patchItem(item.id!, { order_type: name }, { orderType: name }).catch(() => {});

  async function addItem(g: TypeGroupRef): Promise<string | null> {
    const res = await fetch(itemsUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: g.caseId ? undefined : g.projectId, caseId: g.caseId ?? undefined, type: g.type, customTypeCode: g.customTypeCode ?? undefined }),
    }).catch(() => null);
    const b = await res?.json().catch(() => ({}));
    if (!res?.ok) { toast.error(b?.error ?? 'Could not add the item'); return null; }
    onSaved?.();
    return b.item?.id ?? null;
  }
  async function deleteItem(item: PItem) {
    const res = await fetch(itemUrl(item.id!), { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) { toast.error('Could not delete the row'); throw new Error('delete'); }
    toast.success('Row moved to the trash');
    onSaved?.();
  }
  async function deleteProject(p: PProject) {
    const res = await fetch(`/api/production/blocks/${p.id}?kind=${p.kind ?? 'project'}`, { method: 'DELETE' }).catch(() => null);
    const b = await res?.json().catch(() => ({}));
    if (!res?.ok) { toast.error(b?.error ?? 'Could not delete the project'); throw new Error('delete'); }
    toast.success('Project moved to the trash');
    onSaved?.();
  }

  // ── Status list (STATUS / PF SIGN / PO SIGN cells).
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  function openMenu(kind: EditKind, ids: string[], current: string, anchor: HTMLElement) {
    if (!canStatus || !ids.length) return;
    setMenu({ kind, ids, current, rect: anchor.getBoundingClientRect() });
  }
  async function pickStatus(value: string) {
    if (!menu) return;
    const { kind, ids, current } = menu;
    setMenu(null);
    if (ids.length === 1 && value === current) return;
    await patchMany(ids, { [FIELD[kind]]: value }, 'status');
  }

  return {
    pending, view, patchItem, patchMany, undo, pickVendor, pickOrderType, addItem, deleteItem, deleteProject,
    menu, openMenu, closeMenu: () => setMenu(null), pickStatus,
  };
}
