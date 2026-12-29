'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { PItem } from '@/lib/production/boardModel';

// Drag to fill (Trust System §10): press on a CONTAINER NO, PF SIGN STATUS or STATUS cell and drag
// over the cells below (same column) to pick several rows; on release the column's editor opens and
// the value picked goes to every picked row. The cells are marked straight in the DOM, so dragging
// never re-renders the (large) table body.

export type DragCol = 'status' | 'pf' | 'container';

/** The data-* attributes that make a cell draggable (only where the role may edit it). */
export function dragData(col: DragCol, item: PItem, can: boolean): Record<string, string> | undefined {
  return can && item.id ? { 'data-drag-col': col, 'data-item-id': item.id } : undefined;
}

const cellAt = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('td[data-drag-col]') : null);

export function useDragFill(onDone: (col: DragCol, ids: string[], first: HTMLElement) => void) {
  const drag = useRef<{ col: DragCol; ids: string[]; cells: HTMLElement[] } | null>(null);
  const marked = useRef<HTMLElement[]>([]);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  const clear = useCallback(() => {
    for (const el of marked.current) { el.style.boxShadow = ''; el.style.backgroundColor = ''; }
    marked.current = [];
  }, []);

  useEffect(() => {
    const onUp = () => {
      const d = drag.current;
      drag.current = null;
      if (d && d.ids.length > 1) done.current(d.col, d.ids, d.cells[0]);
      else clear();
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [clear]);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const td = cellAt(e.target);
    if (!td) return;
    clear();
    drag.current = { col: td.dataset.dragCol as DragCol, ids: [td.dataset.itemId!], cells: [td] };
  }, [clear]);

  const onMouseOver = useCallback((e: React.MouseEvent) => {
    const d = drag.current;
    if (!d) return;
    const td = cellAt(e.target);
    if (!td || td.dataset.dragCol !== d.col || d.ids.includes(td.dataset.itemId!)) return;
    d.ids.push(td.dataset.itemId!);
    d.cells.push(td);
    window.getSelection()?.removeAllRanges();
    for (const el of d.cells) {
      el.style.boxShadow = 'inset 0 0 0 2px var(--color-secondary-700)';
      el.style.backgroundColor = 'var(--ui-selected-bg)';
    }
    marked.current = [...d.cells];
  }, []);

  return { onMouseDown, onMouseOver, clear };
}
