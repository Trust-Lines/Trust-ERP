'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Select } from '@/components/platform/shared/Select';
import { BUCKET_LABELS } from '@/lib/production/boardModel';
import { CASE_TYPES, CASE_TYPE_CODE, STANDARD_TYPES, type CaseType } from '@/lib/production/cases';
import { CustomTypeInput, forgetKnownTypes, useKnownTypes, type AddedType } from './CustomTypeInput';

// Production Board → "+ Create Missing/Extra" / "+ Create Direct Order" (Trust System §20, §21),
// a side panel in T-ERP's design. The server numbers the case ("440-EX-2", "DO-08") unless a free
// number is typed, and opens one empty row per type.

type Kind = 'missing_extra' | 'direct_order';
type BaseProject = { id: string; code: string; name: string | null; region: string | null };

const FIELD = 'flex flex-col gap-1 text-[12px] font-medium text-ui-heading';
const INPUT = 'h-9 w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2.5 text-[13px] font-normal text-ui-heading outline-none placeholder:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-ui-focus-ring';

export function CreateBlockPanel({ kind, open, onOpenChange, onCreated }: {
  kind: Kind; open: boolean; onOpenChange: (open: boolean) => void; onCreated: () => void;
}) {
  const me = kind === 'missing_extra';
  const known = useKnownTypes();
  const [projects, setProjects] = useState<BaseProject[] | null>(null);
  const [legacy, setLegacy] = useState(false);
  const [query, setQuery] = useState('');
  const [baseId, setBaseId] = useState('');
  const [baseNo, setBaseNo] = useState('');
  const [baseName, setBaseName] = useState('');
  const [caseType, setCaseType] = useState<CaseType>('EXTRA');
  const [index, setIndex] = useState('');
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [bucket, setBucket] = useState('');
  const [types, setTypes] = useState<AddedType[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLegacy(false); setQuery(''); setBaseId(''); setBaseNo(''); setBaseName(''); setCaseType('EXTRA'); setIndex('');
    setNumber(''); setName(''); setAddress(''); setBucket(''); setTypes([]); setError('');
    if (me && projects === null) {
      fetch('/api/production/blocks').then(r => (r.ok ? r.json() : { projects: [] })).then(b => setProjects(b.projects ?? [])).catch(() => setProjects([]));
    }
  }, [open, me, projects]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (projects ?? []).filter(p => !q || p.code.toLowerCase().includes(q) || (p.name ?? '').toLowerCase().includes(q)).slice(0, 50);
  }, [projects, query]);
  const base = projects?.find(p => p.id === baseId);

  const toggle = (t: string) => setTypes(cur => (cur.some(x => x.type === t) ? cur.filter(x => x.type !== t) : [...cur, { type: t, customTypeCode: null }]));
  const customs = types.filter(t => !STANDARD_TYPES.includes(t.type));

  async function create() {
    setError('');
    if (me && !legacy && !baseId) { setError('Pick the project'); return; }
    if (me && legacy && (!baseNo.trim() || !baseName.trim())) { setError('Project number and name are required'); return; }
    if (!me && !name.trim()) { setError('Name is required'); return; }
    if ((!me || legacy) && !bucket) { setError('Pick a region'); return; }
    if (!types.length) { setError('Pick at least one type'); return; }
    setBusy(true);
    const body = me
      ? { kind, caseType, index: index || undefined, bucket: bucket || undefined, types,
          ...(legacy ? { baseProjectNo: baseNo, baseProjectName: baseName } : { baseProjectId: baseId }) }
      : { kind, number: number || undefined, name, address, bucket, types };
    const res = await fetch('/api/production/blocks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const b = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) { setError(b?.error ?? 'Could not create it'); return; }
    if (customs.length) forgetKnownTypes();
    toast.success(`${b.code} created`);
    onOpenChange(false);
    onCreated();
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{me ? 'Create Missing / Extra' : 'Create Direct Order'}</SheetTitle>
          <SheetDescription>
            {me ? 'A missing, extra or replacement job for a project. It opens with an empty row for each type.'
              : 'An order not tied to a customer project. It opens with an empty row for each type.'}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 px-4 pb-4">
          {me ? (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-medium text-ui-heading">Project</span>
                <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-ui-body">
                  <Checkbox checked={legacy} onCheckedChange={v => { setLegacy(!!v); setError(''); }} />
                  Not in T-ERP (older project): type its number and name
                </label>
                {legacy ? (
                  <div className="grid grid-cols-[110px_1fr] gap-2">
                    <input aria-label="Project number" placeholder="Number" className={INPUT} value={baseNo} onChange={e => setBaseNo(e.target.value.toUpperCase())} />
                    <input aria-label="Project name" placeholder="Project name" className={INPUT} value={baseName} onChange={e => setBaseName(e.target.value)} />
                  </div>
                ) : (
                  <>
                    <input aria-label="Search project" placeholder="Search project by number or name..." className={INPUT} value={query} onChange={e => setQuery(e.target.value)} />
                    <div role="listbox" aria-label="Projects" className="max-h-[200px] overflow-y-auto rounded-[6px] border border-ui-divider">
                      {projects === null && <p className="m-0 p-3 text-[12px] text-ui-text-secondary">Loading projects…</p>}
                      {projects && !shown.length && <p className="m-0 p-3 text-[12px] text-ui-text-secondary">No project found.</p>}
                      {shown.map(p => (
                        <button key={p.id} type="button" role="option" aria-selected={p.id === baseId} onClick={() => setBaseId(p.id)}
                          className={`flex w-full cursor-pointer border-0 px-3 py-1.5 text-left text-[13px] text-ui-body hover:bg-ui-hover-bg ${p.id === baseId ? 'bg-ui-selected-bg' : 'bg-transparent'}`}>
                          <span className="font-medium">{p.code}</span>&nbsp;— {(p.name ?? '').split(' - ').slice(1).join(' - ') || p.name}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className={FIELD}>Kind
                  <Select className={INPUT} value={caseType} onChange={e => setCaseType(e.target.value as CaseType)}>
                    {CASE_TYPES.map(c => <option key={c} value={c}>{c[0] + c.slice(1).toLowerCase()} ({CASE_TYPE_CODE[c]})</option>)}
                  </Select>
                </label>
                <label className={FIELD}>Number (optional)
                  <input inputMode="numeric" placeholder="Next free" className={INPUT} value={index} onChange={e => setIndex(e.target.value.replace(/\D/g, ''))} />
                </label>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-[110px_1fr] gap-3">
                <label className={FIELD}>Number
                  <input placeholder="Next free" className={INPUT} value={number} onChange={e => setNumber(e.target.value.toUpperCase())} />
                </label>
                <label className={FIELD}>Name *
                  <input className={INPUT} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Direct Order 8" />
                </label>
              </div>
              <label className={FIELD}>Address
                <input className={INPUT} value={address} onChange={e => setAddress(e.target.value)} />
              </label>
            </>
          )}

          <label className={FIELD}>Region{me && !legacy ? ' (the project’s own if empty)' : ' *'}
            <Select className={INPUT} value={bucket} onChange={e => setBucket(e.target.value)}>
              <option value="">{me && !legacy ? (base?.region ? `Project region (${BUCKET_LABELS.find(b => b.bucket === base.region)?.label ?? base.region})` : '—') : '—'}</option>
              {BUCKET_LABELS.map(b => <option key={b.bucket} value={b.bucket}>{b.label}</option>)}
            </Select>
          </label>

          <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
            <legend className="mb-1 text-[12px] font-medium text-ui-heading">Types *</legend>
            {STANDARD_TYPES.map(t => (
              <label key={t} className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                <Checkbox checked={types.some(x => x.type === t)} onCheckedChange={() => toggle(t)} /> {t}
              </label>
            ))}
            {customs.map(t => (
              <label key={t.type} className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                <Checkbox checked onCheckedChange={() => toggle(t.type)} /> {t.type}
                <span className="text-[11px] text-ui-text-secondary">(custom{t.customTypeCode ? `, PF ${t.customTypeCode}` : ''})</span>
              </label>
            ))}
            <CustomTypeInput known={known} taken={types.map(t => t.type)} onAdd={t => setTypes(cur => [...cur, t])} />
          </fieldset>

          {error && <p role="alert" className="m-0 rounded-[6px] bg-error-light px-3 py-2 text-[12px] text-error-dark">{error}</p>}
        </div>

        <SheetFooter className="flex-row justify-end gap-2 border-t border-ui-divider">
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button loading={busy} onClick={() => void create()}>{me ? 'Create Missing/Extra' : 'Create Direct Order'}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
