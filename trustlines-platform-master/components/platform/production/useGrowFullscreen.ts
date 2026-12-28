'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const MS = 320;
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/** clip-path inset that shows only `r` of a full-window layer. */
function insetOf(r: DOMRect): string {
  const right = Math.max(0, window.innerWidth - r.right);
  const bottom = Math.max(0, window.innerHeight - r.bottom);
  return `inset(${Math.max(0, r.top)}px ${right}px ${bottom}px ${Math.max(0, r.left)}px round 8px)`;
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * A panel that grows from where it sits to fill the window and shrinks back on close (Esc too).
 * Put `ref` on the panel and style it as a fixed full-window layer while `full` is true.
 */
export function useGrowFullscreen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const from = useRef<DOMRect | null>(null);
  const busy = useRef(false);
  const [full, setFull] = useState(false);

  const open = useCallback(() => {
    if (busy.current || !ref.current) return;
    // Only the part of the panel on screen grows: clamp to the window.
    from.current = ref.current.getBoundingClientRect();
    setFull(true);
  }, []);

  const close = useCallback(() => {
    const el = ref.current;
    if (busy.current) return;
    if (!el || !from.current || reduced()) { setFull(false); return; }
    busy.current = true;
    const anim = el.animate(
      [{ clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 }, { clipPath: insetOf(from.current), opacity: 0.6 }],
      { duration: MS - 60, easing: EASE, fill: 'forwards' },
    );
    anim.onfinish = () => { busy.current = false; setFull(false); anim.cancel(); };
  }, []);

  // Grow from the panel's old place once it is the full-window layer.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!full || !el || !from.current || reduced()) return;
    busy.current = true;
    const anim = el.animate(
      [{ clipPath: insetOf(from.current), opacity: 0.6 }, { clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 }],
      { duration: MS, easing: EASE },
    );
    anim.onfinish = () => { busy.current = false; };
    return () => anim.cancel();
  }, [full]);

  // Esc closes (unless a menu, list or dialog is open — Esc is theirs first); the page under it doesn't scroll.
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const open = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')];
      if (open.some(n => n !== ref.current)) return;
      close();
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [full, close]);

  return { ref, full, open, close, toggle: full ? close : open };
}
