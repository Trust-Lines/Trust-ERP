'use client';

import * as React from 'react';
import { Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import { Modal, ModalClose, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import type { Installation } from '@/lib/installations/compute';
import type { Candidate } from '@/lib/installations/fromBoard';
import { DateInput } from '@/components/ui/date-input';

// "Add from projects" (migration 179): pick a dashboard project that isn't (all) at installation
// yet, tick the Trust types going to installation — or all of them — and the start date. Those
// types move to the dashboard's Installation step; the project's other types stay where they are.

export function AddFromProjects({ open, today, onClose, onAdded }: {
  open: boolean; today: string; onClose: () => void; onAdded: (row: Installation, created: boolean) => void;
}) {
  const [list, setList] = React.useState<Candidate[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const [pick, setPick] = React.useState<Candidate | null>(null);
  const [types, setTypes] = React.useState<Set<string>>(new Set());
  const [start, setStart] = React.useState(today);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setList(null); setError(null); setPick(null); setQ(''); setStart(today);
    fetch('/api/installations/candidates').then(async r => {
      const b = await r.json().catch(() => null);
      if (!r.ok) throw new Error(b?.error ?? 'Could not load the projects');
      setList(b.candidates as Candidate[]);
    }).catch(e => setError(e instanceof Error ? e.message : 'Could not load the projects'));
  }, [open, today]);

  const choose = (c: Candidate) => { setPick(c); setTypes(new Set()); };
  const free = pick?.types.filter(t => !t.onSite) ?? [];
  const allOn = free.length > 0 && free.every(t => types.has(t.key));
  const toggle = (k: string) => setTypes(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const shown = (list ?? []).filter(c => {
    const s = q.trim().toLowerCase();
    return !s || `#${c.projectNo} ${c.name} ${c.address ?? ''} ${c.branch ?? ''}`.toLowerCase().includes(s);
  });

  const submit = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      const res = await fetch('/api/installations/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectNo: pick.projectNo, types: free.length === 0 || allOn ? null : [...types], start }),
      });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error ?? 'Could not take it into installation');
      toast.success(`#${pick.projectNo} is at installation${free.length && !allOn ? ` (${[...types].length} type${types.size === 1 ? '' : 's'})` : ''}`);
      onAdded(b.row as Installation, !!b.created);
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not take it into installation'); }
    finally { setBusy(false); }
  };

  const canSubmit = !!pick && !!start && (free.length === 0 || types.size > 0);

  return (
    <Modal open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent size="xl" title="Add from projects"
        description="A project from the dashboard goes into installation. Tick the types being installed — they move to the dashboard’s Installation step, the rest of the project stays where it is."
        footer={(
          <>
            <ModalClose className={modalSecondaryButtonClass}>Cancel</ModalClose>
            <button type="button" disabled={!canSubmit || busy} onClick={() => void submit()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-ui-btn-accent px-4 text-[13px] font-semibold text-ui-btn-accent-fg enabled:hover:brightness-95 disabled:opacity-50">
              {busy && <Loader2 size={14} className="animate-spin" aria-hidden />} Start installation
            </button>
          </>
        )}>
        <div className="flex min-h-[320px] flex-col gap-3 md:flex-row">
          {/* Projects */}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <label className="flex h-9 items-center gap-2 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2.5">
              <Search size={14} aria-hidden className="text-ui-text-secondary" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search # / name / branch" aria-label="Search projects"
                className="min-w-0 flex-1 border-0 bg-transparent text-[13px] outline-none" />
            </label>
            <div role="listbox" aria-label="Projects" className="flex max-h-[360px] flex-col overflow-y-auto rounded-[6px] border border-ui-divider">
              {error && <p className="m-0 p-3 text-[13px]" style={{ color: 'var(--status-t10-fg)' }}>{error}</p>}
              {!list && !error && <p className="m-0 flex items-center gap-2 p-3 text-[13px] text-ui-text-secondary"><Loader2 size={14} className="animate-spin" aria-hidden /> Loading the dashboard’s projects…</p>}
              {list && shown.length === 0 && <p className="m-0 p-3 text-[13px] text-ui-text-secondary">{list.length ? 'No project matches.' : 'Every dashboard project is at installation already.'}</p>}
              {shown.map(c => (
                <button key={c.projectNo} type="button" role="option" aria-selected={pick?.projectNo === c.projectNo} onClick={() => choose(c)}
                  className={`flex flex-col items-start gap-0.5 border-0 border-b border-solid border-ui-divider px-3 py-2 text-left last:border-b-0 ${pick?.projectNo === c.projectNo ? 'bg-ui-hover-bg' : 'bg-transparent hover:bg-ui-hover-bg'}`}>
                  <span className="text-[13px] font-semibold text-ui-heading">#{c.projectNo} {c.name}</span>
                  <span className="text-[11.5px] text-ui-text-secondary">
                    {[c.branch, c.address].filter(Boolean).join(' · ')}
                    {c.types.some(t => t.onSite) && ' · some types at installation'}
                    {c.plannedRow && ` · planned ${c.plannedRow.start ?? ''}`}
                  </span>
                </button>
              ))}
            </div>
          </div>
          {/* Types + date */}
          <div className="flex w-full flex-col gap-3 md:w-[300px]">
            {!pick ? <p className="m-0 text-[13px] text-ui-text-secondary">Pick a project on the left.</p> : (
              <>
                <p className="m-0 text-[13px] font-semibold text-ui-heading">#{pick.projectNo} {pick.name}</p>
                {pick.types.length === 0 ? (
                  <p className="m-0 text-[12.5px] text-ui-text-secondary">No types in the Trust System yet — the whole project goes into installation.</p>
                ) : (
                  <div className="flex flex-col gap-1.5" role="group" aria-label="Types">
                    <label className="flex items-center gap-2 border-b border-ui-divider pb-1.5 text-[13px] font-semibold text-ui-heading">
                      <Checkbox checked={allOn} onCheckedChange={v => setTypes(v ? new Set(free.map(t => t.key)) : new Set())} /> All types
                    </label>
                    {pick.types.map(t => (
                      <label key={t.key} className={`flex items-start gap-2 text-[13px] ${t.onSite ? 'text-ui-text-secondary' : 'text-ui-body'}`}>
                        <Checkbox checked={t.onSite || types.has(t.key)} disabled={t.onSite} onCheckedChange={() => toggle(t.key)} />
                        <span className="flex flex-col">
                          <span>{t.label}{t.onSite && ' · at installation'}</span>
                          {t.statuses.length > 0 && <span className="text-[11px] text-ui-text-secondary">{t.statuses.join(', ')}</span>}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                <label className="flex flex-col gap-1 text-[12px] font-medium text-ui-text-secondary">
                  Installation start
                  <DateInput type="date" value={start} onChange={e => setStart(e.target.value)}
                    className="h-9 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2 text-[13px] text-ui-body" />
                </label>
                {pick.plannedRow && (
                  <p className="m-0 text-[11.5px] text-ui-text-secondary">Its planned row in the register (start {pick.plannedRow.start ?? '—'}) is used: it becomes In Progress.</p>
                )}
              </>
            )}
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
}
