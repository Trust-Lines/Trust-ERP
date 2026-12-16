'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The board's own horizontal scrollbar sits at its bottom. When that bottom is below the
 * window, a second bar pinned to the bottom of the window (sticky) scrolls the board instead.
 * The pinned bar shows only while the board's own bar is out of sight, so the two never
 * show at the same time.
 * `remeasureKey` re-attaches the size observer when the board's content changes shape.
 */
export function useStickyScrollbar(remeasureKey: unknown) {
  const boxRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);
  const [bar, setBar] = useState({ scroll: 0, client: 0 });
  const [bottomHidden, setBottomHidden] = useState(false);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      setBar(b => (b.scroll === box.scrollWidth && b.client === box.clientWidth ? b : { scroll: box.scrollWidth, client: box.clientWidth }));
      const viewport = window.visualViewport?.height ?? window.innerHeight;
      setBottomHidden(box.getBoundingClientRect().bottom > viewport + 1);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(box);
    if (box.firstElementChild) ro.observe(box.firstElementChild);
    // Capture: the page may scroll inside a layout container, not the window.
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [remeasureKey]);
  const follow = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (!from || !to) return;
    if (syncing.current) { syncing.current = false; return; }
    if (to.scrollLeft !== from.scrollLeft) { syncing.current = true; to.scrollLeft = from.scrollLeft; }
  };
  const overflowing = bar.scroll > bar.client + 1;
  const showBar = overflowing && bottomHidden;
  // A freshly shown pinned bar starts at 0: line it up with where the board already is.
  useEffect(() => {
    if (showBar && barRef.current && boxRef.current) barRef.current.scrollLeft = boxRef.current.scrollLeft;
  }, [showBar]);
  return {
    boxRef, barRef,
    /** Content wider than the box and the box's own scrollbar is below the window. */
    showBar,
    barWidth: bar.scroll,
    onBoxScroll: () => follow(boxRef.current, barRef.current),
    onBarScroll: () => follow(barRef.current, boxRef.current),
  };
}
