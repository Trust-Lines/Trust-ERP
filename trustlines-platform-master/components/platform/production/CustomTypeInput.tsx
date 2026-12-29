'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cleanTypeCode, standardType, suggestTypeCode } from '@/lib/production/cases';

// "New custom type" + its PF short code (Trust System §11.4, asked in the new system): a name the
// board already knows (any case) is reused with its code, so no spelling twin is made; a new name
// asks "PF code" (suggested: initials / first 3 letters), which its PF codes are built with.

export interface KnownType { name: string; code: string }
export type AddedType = { type: string; customTypeCode: string | null };

let cache: Promise<KnownType[]> | null = null;
/** The custom types on the board, loaded once per page. */
export function useKnownTypes(): KnownType[] {
  const [known, setKnown] = useState<KnownType[]>([]);
  useEffect(() => {
    cache ??= fetch('/api/production/custom-types').then(r => (r.ok ? r.json() : { types: [] })).then(b => b.types ?? []).catch(() => []);
    let live = true;
    void cache.then(t => { if (live) setKnown(t); });
    return () => { live = false; };
  }, []);
  return known;
}
/** Forget the cached list (after a new type was saved). */
export const forgetKnownTypes = () => { cache = null; };

const INPUT = 'h-8 min-w-0 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2.5 text-[13px] text-ui-heading outline-none placeholder:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-ui-focus-ring';

export function CustomTypeInput({ known, taken, onAdd }: {
  known: KnownType[];
  /** Types already in the form (any case): adding one again is an error. */
  taken: string[];
  onAdd: (t: AddedType) => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [error, setError] = useState('');
  const clean = name.replace(/\s+/g, ' ').trim();
  const std = clean ? standardType(clean) : null;
  const same = clean && !std ? known.find(k => k.name.toLowerCase() === clean.toLowerCase()) : undefined;
  const needsCode = !!clean && !std && !same;
  const shownCode = codeTouched ? code : suggestTypeCode(clean);

  function add() {
    if (!/[A-Za-z0-9]/.test(clean)) { setError('Name needs at least one letter or digit'); return; }
    const type = std ?? same?.name ?? clean;
    if (taken.some(t => t.toLowerCase() === type.toLowerCase())) { setError('This type already exists'); return; }
    let c: string | null = null;
    if (needsCode) {
      c = cleanTypeCode(shownCode);
      if (!c) { setError('Enter a PF code: 1–10 letters or digits'); return; }
      const owner = known.find(k => k.code === c);
      if (owner) { setError(`PF code ${c} is already used by ${owner.name}`); return; }
    }
    onAdd({ type, customTypeCode: c ?? same?.code ?? null });
    setName(''); setCode(''); setCodeTouched(false); setError('');
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-1.5">
        <input aria-label="New custom type" placeholder="New custom type" className={`${INPUT} flex-1`} value={name}
          onChange={e => { setName(e.target.value); setError(''); }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        {needsCode && (
          <input aria-label="PF code for this type" title="PF short code: PF codes of this type are built with it" placeholder="PF code"
            className={`${INPUT} w-[84px] font-mono uppercase`} maxLength={10} value={shownCode}
            onChange={e => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setCodeTouched(true); setError(''); }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        )}
        <Button size="sm" variant="secondary" onClick={add} disabled={!clean}>Add</Button>
      </div>
      {needsCode && !error && (
        <span className="text-[11px] text-ui-text-secondary">PF codes of this type: <span className="font-mono">VENDOR-NO-{shownCode || '?'}01</span></span>
      )}
      {same && !error && <span className="text-[11px] text-ui-text-secondary">Existing type, PF code <span className="font-mono">{same.code}</span></span>}
      {error && <span role="alert" className="text-[11px] text-error-normal">{error}</span>}
    </div>
  );
}
