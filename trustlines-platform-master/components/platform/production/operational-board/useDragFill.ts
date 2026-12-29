'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { PItem } from '@/lib/production/boardModel';

// Drag to fill (Trust System §10): press on a CONTAINER NO, PF SIGN STATUS or STATUS cell and drag
// over the cells below or above (same column) to pick several rows; on release the column's editor
// opens and the value picked goes to every picked row. The cells are marked straight in the DOM, so
// dragging never re-renders the (large) table body.

export type DragCol = 'status' | 'pf' | 'container';

/** The data-* attributes that make a cell draggable (only where the role may edit it). */
export function dragData(col: DragCol, item: PItem, can: boolean): Record<string, string> | undefined {
  return can && item.id ? { 'data-drag-col': col, 'data-item-id': item.id } : undefined;
}

/** The cells from `from` to `to` (inclusive, either direction) of a column, in table order. */
export function dragRange<T>(cells: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0) return [];
  return from <= to ? cells.slice(from, to + 1) : cells.slice(to, from + 1);
}

const cellAt = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('td[data-drag-col]') : null);

type Drag = { col: DragCol; start: HTMLElement; column: HTMLElement[]; cells: HTMLElement[] };

export function useDragFill(onDone: (col: DragCol, ids: string[], first: HTMLElement) => void) {
  const drag = useRef<Drag | null>(null);
  const marked = useRef<HTMLElement[]>([]);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  const paint = useCallback((cells: HTMLElement[]) => {
    for (const el of marked.current) if (!cells.includes(el)) { el.style.boxShadow = ''; el.style.backgroundColor = ''; }
    for (const el of cells) {
      el.style.boxShadow = 'inset 0 0 0 2px var(--color-secondary-700)';
      el.style.backgroundColor = 'var(--ui-selected-bg)';
    }
    marked.current = cells;
  }, []);
  const clear = useCallback(() => paint([]), [paint]);

  useEffect(() => {
    const onUp = () => {
      const d = drag.current;
      drag.current = null;
      if (!d || d.cells.length < 2) { if (d) clear(); return; }
      // The browser sends a click right after this mouseup. Opened now, the editor would take that
      // click as a press outside it and close at once — so swallow that click and open afterwards.
      const swallow = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); };
      window.addEventListener('click', swallow, true);
      const ids = d.cells.map(c => c.dataset.itemId!);
      const first = d.cells[0];
      window.setTimeout(() => {
        window.removeEventListener('click', swallow, true);
        if (first.isConnected) done.current(d.col, ids, first);
        else clear();
      }, 0);
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [clear]);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const td = cellAt(e.target);
    if (!td) return;
    clear();
    const col = td.dataset.dragCol as DragCol;
    const table = td.closest('table');
    const column = table ? [...table.querySelectorAll<HTMLElement>(`td[data-drag-col="${col}"]`)] : [td];
    drag.current = { col, start: td, column, cells: [td] };
  }, [clear]);

  const onMouseOver = useCallback((e: React.MouseEvent) => {
    const d = drag.current;
    if (!d) return;
    const td = cellAt(e.target);
    if (!td || td.dataset.dragCol !== d.col) return;
    // Every cell between the pressed one and the one under the pointer, so a fast drag skips none.
    const cells = dragRange(d.column, d.column.indexOf(d.start), d.column.indexOf(td));
    if (!cells.length || (cells.length === d.cells.length && cells[0] === d.cells[0])) return;
    d.cells = cells;
    window.getSelection()?.removeAllRanges();
    paint(cells.length > 1 ? cells : []);
  }, [paint]);

  return { onMouseDown, onMouseOver, clear };
}
