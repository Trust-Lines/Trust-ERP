'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';

// Dashboard → search a project: type a number ("409") or a name ("Al Burak") and the board scrolls to
// the first card that has it, which lights up for a moment. More than one card (a partly shipped
// project's two cards, a client's sites): ‹ › or Enter / Shift+Enter go to the next / previous.
// Searches the cards on the board now (after the filters), by number, name and address.

const FLASH_MS = 2600;

/** Cards on the page whose search text has every word typed. Pure on the given elements. */
export function matchCards(els: Iterable<Element>, query: string): Element[] {
  const words = query.trim().toLowerCase().replace(/^#/, '').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return [...els].filter(el => { const t = el.getAttribute('data-card-search') ?? ''; return words.every(w => t.includes(w)); });
}

export function BoardSearch() {
  const [q, setQ] = React.useState('');
  const [hits, setHits] = React.useState<Element[]>([]);
  const [at, setAt] = React.useState(0);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const go = React.useCallback((list: Element[], i: number) => {
    if (!list.length) return;
    const n = ((i % list.length) + list.length) % list.length;
    setAt(n);
    const el = list[n] as HTMLElement;
    document.querySelectorAll('[data-flash]').forEach(e => e.removeAttribute('data-flash'));
    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    el.setAttribute('data-flash', '');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => el.removeAttribute('data-flash'), FLASH_MS);
  }, []);

  // Typing: find the cards a moment after the last key, and go to the first.
  React.useEffect(() => {
    const t = setTimeout(() => {
      const list = matchCards(document.querySelectorAll('[data-card-search]'), q);
      setHits(list);
      setAt(0);
      if (list.length) go(list, 0);
    }, 300);
    return () => clearTimeout(t);
  }, [q, go]);
  React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const step = (d: number) => go(hits, at + d);
  const typed = q.trim().length > 0;

  return (
    <div className="flex h-9 items-center gap-1 rounded-[6px] border border-solid border-[var(--ui-input-border)] bg-ui-input-bg pl-2.5 pr-1 text-[13px]">
      <Search size={14} aria-hidden className="shrink-0 text-ui-text-secondary" />
      <input
        type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a project…" aria-label="Find a project on the board"
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
          if (e.key === 'Escape') setQ('');
        }}
        className="w-[150px] bg-transparent text-ui-body outline-none placeholder:text-ui-text-disabled [&::-webkit-search-cancel-button]:hidden"
      />
      {typed && (
        <>
          <span className="whitespace-nowrap px-1 text-[12px] tabular-nums text-ui-text-secondary" aria-live="polite">
            {hits.length ? `${at + 1}/${hits.length}` : 'None'}
          </span>
          <button type="button" aria-label="Previous card" disabled={hits.length < 2} onClick={() => step(-1)}
            className="grid size-7 place-items-center rounded-[4px] text-ui-body hover:bg-ui-hover-bg disabled:opacity-30"><ChevronLeft size={15} /></button>
          <button type="button" aria-label="Next card" disabled={hits.length < 2} onClick={() => step(1)}
            className="grid size-7 place-items-center rounded-[4px] text-ui-body hover:bg-ui-hover-bg disabled:opacity-30"><ChevronRight size={15} /></button>
          <button type="button" aria-label="Clear the search" onClick={() => setQ('')}
            className="grid size-7 place-items-center rounded-[4px] text-ui-body hover:bg-ui-hover-bg"><X size={14} /></button>
        </>
      )}
    </div>
  );
}
