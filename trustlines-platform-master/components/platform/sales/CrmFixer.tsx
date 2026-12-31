'use client';

// Clients & Leads → Fix data (edit.crm_fix): merge duplicate clients, give a brand one official
// spelling everywhere, undo any fix. The GM sits with the business owner and decides each one;
// nothing is merged automatically — the suggestions only pre-select.

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { GitMerge, History, Tag, Undo2, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal, ModalContent } from '@/components/ui/modal';
import { InlineNotice } from '@/components/ui/inline-notice';
import { ToneChip } from '@/components/ui/tone-chip';
import { formatDateTime } from '@/lib/formatDate';
import { brandKey, type HubBrand, type HubCustomer, type HubDeal } from '@/lib/sales/clientsHub';
import type { HubPayload } from '@/lib/sales/clientsHubServer';
import { cn } from '@/lib/utils';

const MUTED = 'text-ui-text-secondary';
const FIELD_CLS = 'h-9 w-full rounded-[6px] border border-ui-divider bg-ui-surface px-3 text-[14px] outline-none focus-visible:outline-2 focus-visible:outline-ui-focus-ring';

async function post(body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch('/api/sales/crm-fix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (res.ok) return null;
  const j = await res.json().catch(() => ({}));
  return (j as { error?: string }).error ?? `The fix failed (${res.status})`;
}

/** Clients that look like the same one: the same spelling-proof name. */
export function duplicateGroups(customers: HubCustomer[]): HubCustomer[][] {
  const by = new Map<string, HubCustomer[]>();
  for (const c of customers) {
    const k = brandKey(c.name);
    if (k) (by.get(k) ?? by.set(k, []).get(k)!).push(c);
  }
  return [...by.values()].filter(g => g.length > 1).sort((a, b) => b.length - a.length || a[0].name.localeCompare(b[0].name));
}

/** The record to keep by default: a Client before a Lead, then the one with the most behind it. */
function defaultKeep(list: HubCustomer[]): HubCustomer {
  return [...list].sort((a, b) =>
    Number(b.kind === 'client') - Number(a.kind === 'client') || b.projects - a.projects
    || (b.opportunities + b.potentials) - (a.opportunities + a.potentials))[0];
}

export function FixPanel({ data, onReviewClients, onReviewBrands }: {
  data: HubPayload; onReviewClients: (ids: string[]) => void; onReviewBrands: (keys: string[]) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groups = useMemo(() => duplicateGroups(data.customers), [data.customers]);
  const brandFixes = useMemo(() => data.brands.filter(b => !b.official && b.variants.length > 1), [data.brands]);
  const history = data.fix?.history ?? [];

  const undo = async (id: string) => {
    setBusy(id); setError(null);
    const err = await post({ action: 'undo', id });
    setBusy(null);
    if (err) setError(err); else router.refresh();
  };

  return (
    <div className="grid gap-3 rounded-[8px] border border-ui-divider bg-ui-surface-elevated p-3 lg:grid-cols-3">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ui-heading"><GitMerge size={14} /> Same client, several records ({groups.length})</div>
        <div className="flex max-h-[220px] flex-col gap-1 overflow-y-auto">
          {groups.length ? groups.map(g => (
            <button key={g[0].id} type="button" onClick={() => onReviewClients(g.map(c => c.id))}
              className="flex items-center justify-between gap-2 rounded-[6px] border border-ui-divider px-2.5 py-1.5 text-left text-[13px] hover:bg-ui-selected-bg">
              <span className="truncate">{g[0].name}</span>
              <span className={cn('shrink-0 text-[12px]', MUTED)}>
                {g.length} records · {g.filter(c => c.kind === 'client').length} client / {g.filter(c => c.kind === 'lead').length} lead
              </span>
            </button>
          )) : <span className={cn('text-[13px]', MUTED)}>No duplicates found by name.</span>}
        </div>
        <span className={cn('text-[12px]', MUTED)}>Or tick any rows in the Clients / Leads lists and press “Merge clients”.</span>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ui-heading"><Tag size={14} /> Brands written several ways ({brandFixes.length})</div>
        <div className="flex max-h-[220px] flex-col gap-1 overflow-y-auto">
          {brandFixes.length ? brandFixes.map(b => (
            <button key={b.key} type="button" onClick={() => onReviewBrands([b.key])}
              className="flex items-center justify-between gap-2 rounded-[6px] border border-ui-divider px-2.5 py-1.5 text-left text-[13px] hover:bg-ui-selected-bg">
              <span className="truncate">{b.name}</span>
              <span className={cn('shrink-0 truncate text-[12px]', MUTED)}>{b.variants.join(' · ')}</span>
            </button>
          )) : <span className={cn('text-[13px]', MUTED)}>Every grouped brand already has one spelling.</span>}
        </div>
        <span className={cn('text-[12px]', MUTED)}>Brands tab: tick brands (e.g. “TEDDY” and “Teddy’s Market”) and press “Set brand name”.</span>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ui-heading"><History size={14} /> Fix history</div>
        {error && <InlineNotice tone="error">{error}</InlineNotice>}
        <div className="flex max-h-[220px] flex-col gap-1 overflow-y-auto">
          {history.length ? history.map(h => (
            <div key={h.id} className="flex items-center justify-between gap-2 rounded-[6px] border border-ui-divider px-2.5 py-1.5 text-[13px]">
              <span className="min-w-0">
                <ToneChip tone={h.kind === 'client' ? 'info' : 'n2'}>{h.kind === 'client' ? 'Clients merged' : 'Brand'}</ToneChip>{' '}
                <span className="font-medium">{h.label ?? '—'}</span>
                <span className={cn('block text-[12px]', MUTED)}>{formatDateTime(h.at)} · {h.by ?? '—'} · {h.moved} rows{h.undone ? ' · undone' : ''}</span>
              </span>
              {!h.undone && (
                <Button size="sm" variant="ghost" disabled={busy === h.id} onClick={() => undo(h.id)}><Undo2 size={13} /> {busy === h.id ? 'Undoing…' : 'Undo'}</Button>
              )}
            </div>
          )) : <span className={cn('text-[13px]', MUTED)}>No fixes yet.</span>}
        </div>
      </div>
    </div>
  );
}

export function MergeClientsModal({ open, onClose, customers, deals, contacts }: {
  open: boolean; onClose: () => void; customers: HubCustomer[];
  deals: Map<string, HubDeal[]>; contacts: HubPayload['contacts'];
}) {
  const router = useRouter();
  const [keep, setKeep] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kept = customers.find(c => c.id === keep) ?? (customers.length ? defaultKeep(customers) : null);
  // GM rule: a brand leads the name ("Teddy's Market"); no brand → the person's name.
  const suggested = kept ? (customers.flatMap(c => c.brands)[0] ?? kept.person ?? kept.name) : '';
  const finalName = name ?? suggested;
  const others = customers.filter(c => c.id !== kept?.id);
  const moving = others.reduce((s, c) => {
    const ds = deals.get(c.id) ?? [];
    return {
      opps: s.opps + ds.filter(d => d.kind === 'opportunity').length,
      pots: s.pots + ds.filter(d => d.kind === 'potential').length,
      projects: s.projects + c.projects,
      contacts: s.contacts + (contacts[c.id]?.length ?? 0),
    };
  }, { opps: 0, pots: 0, projects: 0, contacts: 0 });

  const close = () => { setKeep(null); setName(null); setError(null); onClose(); };
  const submit = async () => {
    if (!kept || !others.length) return;
    setBusy(true); setError(null);
    const err = await post({ action: 'merge_clients', into: kept.id, from: others.map(c => c.id), name: finalName.trim() });
    setBusy(false);
    if (err) { setError(err); return; }
    close();
    router.refresh();
  };

  return (
    <Modal open={open} onOpenChange={o => { if (!o) close(); }}>
      <ModalContent size="lg" title="Merge clients" description="Everything moves to the record you keep. Nothing is deleted — Undo puts it back."
        footer={<>
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button onClick={submit} disabled={busy || others.length === 0 || !finalName.trim()}>{busy ? 'Merging…' : `Merge ${customers.length} into one`}</Button>
        </>}>
        <div className="flex flex-col gap-4">
          {customers.length < 2 && <InlineNotice tone="info">Pick at least two records to merge.</InlineNotice>}
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-[12px] font-medium">Keep this record</legend>
            {customers.map(c => (
              <label key={c.id} className={cn('flex cursor-pointer items-start gap-2.5 rounded-[6px] border px-3 py-2 text-[13px]',
                c.id === kept?.id ? 'border-primary-700 bg-ui-selected-bg' : 'border-ui-divider')}>
                <input type="radio" name="keep" className="mt-1" checked={c.id === kept?.id} onChange={() => setKeep(c.id)} />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{c.name}</span>{c.person && <span className={MUTED}> · {c.person}</span>}{' '}
                  <ToneChip tone={c.kind === 'client' ? 'success' : 'info'}>{c.kind === 'client' ? 'Client' : 'Lead'}</ToneChip>
                  <span className={cn('block text-[12px]', MUTED)}>
                    {c.opportunities} opportunities · {c.potentials} potentials · {c.projects} projects · {contacts[c.id]?.length ?? 0} contacts
                    {c.email ? ` · ${c.email}` : ''}{c.phone ? ` · ${c.phone}` : ''}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Name after the merge</span>
            <input className={FIELD_CLS} value={finalName} onChange={e => setName(e.target.value)} maxLength={200} />
            <span className={cn('text-[12px]', MUTED)}>Shown on every page that shows this client.</span>
          </label>
          {others.length > 0 && (
            <InlineNotice tone="info">
              Moving to “{finalName.trim() || '—'}”: {moving.opps} opportunities, {moving.pots} potentials, {moving.projects} projects, {moving.contacts} contacts
              — plus their locations, needs, files, e-mails and campaign answers.
            </InlineNotice>
          )}
          {error && <InlineNotice tone="error">{error}</InlineNotice>}
        </div>
      </ModalContent>
    </Modal>
  );
}

export function BrandModal({ open, onClose, brands }: { open: boolean; onClose: () => void; brands: HubBrand[] }) {
  const router = useRouter();
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const finalName = name ?? (brands.find(b => b.official)?.name ?? brands[0]?.name ?? '');
  const spellings = [...new Set(brands.flatMap(b => [b.name, ...b.variants]))].sort();
  const records = brands.reduce((s, b) => s + b.opps + b.pots, 0);

  const close = () => { setName(null); setError(null); onClose(); };
  const submit = async () => {
    setBusy(true); setError(null);
    const err = await post({ action: 'set_brand', keys: brands.map(b => b.key), name: finalName.trim() });
    setBusy(false);
    if (err) { setError(err); return; }
    close();
    router.refresh();
  };

  return (
    <Modal open={open} onOpenChange={o => { if (!o) close(); }}>
      <ModalContent size="md" title={brands.length > 1 ? 'Merge brands' : 'Set the brand name'}
        description="One official spelling, written on every record. New deals written any of these ways join it."
        footer={<>
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !finalName.trim() || !brands.length}>{busy ? 'Saving…' : 'Save brand'}</Button>
        </>}>
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Official name</span>
            <input className={FIELD_CLS} value={finalName} onChange={e => setName(e.target.value)} maxLength={200} />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Written today as</span>
            <div className="flex flex-wrap gap-1.5">{spellings.map(s => <ToneChip key={s} tone="n2">{s}</ToneChip>)}</div>
          </div>
          <InlineNotice tone="info"><Wand2 size={14} className="mr-1 inline" />{records} opportunities and potentials (and any contact, lead or design job with this brand) will read “{finalName.trim() || '—'}”.</InlineNotice>
          {error && <InlineNotice tone="error">{error}</InlineNotice>}
        </div>
      </ModalContent>
    </Modal>
  );
}
