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
import { Checkbox } from '@/components/ui/checkbox';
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

/** Clients that look like the same one: the same spelling-proof name. Architects / contractors are left out — they get linked, not merged. */
export function duplicateGroups(customers: HubCustomer[]): HubCustomer[][] {
  const by = new Map<string, HubCustomer[]>();
  for (const c of customers) {
    if (c.partner) continue;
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

const STAGE_LABEL: Record<string, string> = {
  closed_won: 'Closed Won', working_on_it_trust: 'Working on it Trust', closed_lost: 'Closed Lost', on_hold: 'On Hold',
  proposal: 'Proposal', negotiation: 'Negotiation', sales_accepted: 'Sales Accepted', discovery: 'Discovery', new: 'New',
};
const stageText = (s: string) => STAGE_LABEL[s] ?? (s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/_/g, ' '));
const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

type PersonPick = { key: string; name: string; email: string | null; phone: string | null; from: string };

/** People named on the records (the "· Prince Patel" part) who aren't a contact yet — offered as new contacts. */
export function peopleToAdd(customers: HubCustomer[], contacts: HubPayload['contacts']): PersonPick[] {
  const existing = customers.flatMap(c => contacts[c.id] ?? []);
  const out: PersonPick[] = [];
  for (const c of customers) {
    const name = c.person?.trim();
    if (!name || existing.some(x => same(x.name, name)) || out.some(p => same(p.name, name))) continue;
    out.push({ key: c.id, name, email: c.email, phone: c.phone, from: c.name });
  }
  return out;
}

/** Things to look at before merging. */
export function mergeWarnings(customers: HubCustomer[]): string[] {
  const w: string[] = [];
  const people = [...new Set(customers.map(c => c.person?.trim()).filter(Boolean) as string[])];
  if (people.length > 1) {
    w.push(`These records name ${people.length} different people (${people.join(', ')}). Merge only if they are one business — partners of the same company. Two owners who each run a store of the same brand are two clients.`);
  }
  const emails = [...new Set(customers.map(c => c.email?.trim().toLowerCase()).filter(Boolean))];
  const phones = [...new Set(customers.map(c => c.phone?.replace(/\D/g, '')).filter(Boolean))];
  if (emails.length > 1 || phones.length > 1) {
    w.push(`They have ${emails.length > 1 ? `${emails.length} different e-mails` : ''}${emails.length > 1 && phones.length > 1 ? ' and ' : ''}${phones.length > 1 ? `${phones.length} different phones` : ''}. The card's main e-mail / phone will be the kept record's; the others stay reachable through the contacts that move with them (and any person you tick to add).`);
  }
  const brands = [...new Set(customers.flatMap(c => c.brands))];
  if (brands.length > 1) w.push(`More than one brand: ${brands.join(', ')}. All of them stay on the merged client.`);
  return w;
}

export function MergeClientsModal({ open, onClose, customers, deals, contacts, projects }: {
  open: boolean; onClose: () => void; customers: HubCustomer[];
  deals: Map<string, HubDeal[]>; contacts: HubPayload['contacts']; projects: HubPayload['projects'];
}) {
  const router = useRouter();
  const [keep, setKeep] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  // Primary contacts after the merge — several allowed (migration 203). Keys: contact id, or "new:<key>" for a person being added.
  const [primary, setPrimary] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kept = customers.find(c => c.id === keep) ?? (customers.length ? defaultKeep(customers) : null);
  // GM rule: a brand leads the name ("Teddy's Market"); no brand → the person's name.
  const suggested = kept ? (customers.flatMap(c => c.brands)[0] ?? kept.person ?? kept.name) : '';
  const finalName = name ?? suggested;
  const others = customers.filter(c => c.id !== kept?.id);

  const all = customers.flatMap(c => deals.get(c.id) ?? []);
  const opps = all.filter(d => d.kind === 'opportunity').sort((a, b) => b.date.localeCompare(a.date));
  const pots = all.filter(d => d.kind === 'potential').sort((a, b) => b.date.localeCompare(a.date));
  const projectIds = [...new Set(opps.map(d => d.projectId).filter(Boolean) as string[])];
  const existingContacts = customers.flatMap(c => contacts[c.id] ?? []);
  const offers = peopleToAdd(customers, contacts);
  const adding = offers.filter(p => !skip.has(p.key));
  const brands = [...new Set(customers.flatMap(c => c.brands))];
  const becomes = customers.some(c => c.kind === 'client') ? 'Client' : 'Lead';
  const warnings = mergeWarnings(customers);
  const partners = customers.filter(c => c.partner);
  const primaries = primary ?? new Set(existingContacts.filter(x => x.is_primary).map(x => x.id));
  const togglePrimary = (k: string) => setPrimary(() => { const n = new Set(primaries); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const close = () => { setKeep(null); setName(null); setSkip(new Set()); setPrimary(null); setError(null); onClose(); };
  const submit = async () => {
    if (!kept || !others.length) return;
    setBusy(true); setError(null);
    const err = await post({
      action: 'merge_clients', into: kept.id, from: others.map(c => c.id), name: finalName.trim(),
      contacts: adding.map(p => ({ name: p.name, email: p.email, phone: p.phone, primary: primaries.has(`new:${p.key}`) })),
      primary: existingContacts.filter(x => primaries.has(x.id)).map(x => x.id),
    });
    setBusy(false);
    if (err) { setError(err); return; }
    close();
    router.refresh();
  };

  const H = 'text-[12px] font-semibold uppercase tracking-wide text-ui-text-secondary';
  const LIST = 'flex max-h-[160px] flex-col gap-1 overflow-y-auto';
  const ITEM = 'flex items-center justify-between gap-2 rounded-[6px] border border-ui-divider px-2.5 py-1 text-[12px]';
  const leadOptions = customers.filter(c => c.email || c.phone);

  return (
    <Modal open={open} onOpenChange={o => { if (!o) close(); }}>
      <ModalContent size="xl" title="Merge clients" description="These records become one client. Nothing is deleted — Undo puts it back."
        footer={<>
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button onClick={submit} disabled={busy || others.length === 0 || !finalName.trim() || partners.length > 0}>{busy ? 'Merging…' : `Merge ${customers.length} into one`}</Button>
        </>}>
        <div className="flex flex-col gap-4">
          {customers.length < 2 && <InlineNotice tone="info">Pick at least two records to merge.</InlineNotice>}
          {partners.length > 0 && (
            <InlineNotice tone="error">
              {partners.map(c => c.name).join(', ')} {partners.length > 1 ? 'are' : 'is an'} {partners.length > 1 ? 'architects / contractors' : partners[0].partner}. They are not merged into a client — open the client and add them under “Architects & contractors” instead.
            </InlineNotice>
          )}

          {/* 1) Suggested result — what the one client will be */}
          <section className="flex flex-col gap-3 rounded-[8px] border border-primary-700 bg-ui-selected-bg p-4" aria-label="Suggested result">
            <div className="flex flex-wrap items-center gap-2">
              <span className={H}>Suggested result</span>
              <ToneChip tone={becomes === 'Client' ? 'success' : 'info'}>{becomes}</ToneChip>
              {brands.map(b => <ToneChip key={b} tone="n2">{b}</ToneChip>)}
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium">Name</span>
              <input className={cn(FIELD_CLS, 'h-10 text-[16px] font-semibold')} value={finalName} onChange={e => setName(e.target.value)} maxLength={200} />
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[['Opportunities', opps.length], ['Potentials', pots.length], ['Projects', projectIds.length], ['Contacts', existingContacts.length + adding.length]].map(([l, n]) => (
                <div key={l} className="rounded-[6px] border border-ui-divider bg-ui-surface-elevated px-3 py-2">
                  <div className="text-[20px] font-semibold leading-6 text-ui-heading">{n}</div>
                  <div className={cn('text-[12px]', MUTED)}>{l}</div>
                </div>
              ))}
            </div>
            <div className={cn('text-[12px]', MUTED)}>
              {becomes === 'Client' ? 'Client, because at least one record has a won deal or a project.' : 'Lead — none of the records has a won deal or a project yet.'}
              {' '}Main e-mail / phone: {[kept?.email, kept?.phone].filter(Boolean).join(' · ') || '—'}
            </div>
          </section>

          {/* 2) What goes into it */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className={H}>Records being merged ({customers.length})</div>
              <div className="flex max-h-[260px] flex-col gap-1 overflow-y-auto">
                {customers.map(c => (
                  <div key={c.id} className="rounded-[6px] border border-ui-divider px-3 py-1.5 text-[13px]">
                    <span className="font-medium">{c.name}</span>{c.person && <span className={MUTED}> · {c.person}</span>}{' '}
                    <ToneChip tone={c.kind === 'client' ? 'success' : 'info'}>{c.kind === 'client' ? 'Client' : 'Lead'}</ToneChip>
                    <span className={cn('block text-[12px]', MUTED)}>
                      brings {c.opportunities} opportunities · {c.potentials} potentials · {c.projects} projects · {contacts[c.id]?.length ?? 0} contacts
                    </span>
                  </div>
                ))}
              </div>
              {offers.length > 0 && (
                <fieldset className="flex flex-col gap-1.5">
                  <legend className="mb-1 text-[12px] font-medium">Also keep these people as contacts</legend>
                  {offers.map(p => (
                    <label key={p.key} className="flex items-start gap-2.5 rounded-[6px] border border-ui-divider px-3 py-2 text-[13px]">
                      <Checkbox checked={!skip.has(p.key)} onCheckedChange={() => setSkip(s => { const n = new Set(s); if (n.has(p.key)) n.delete(p.key); else n.add(p.key); return n; })} />
                      <span><span className="font-medium">{p.name}</span>
                        <span className={cn('block text-[12px]', MUTED)}>{[p.email, p.phone].filter(Boolean).join(' · ') || 'no e-mail / phone'}</span></span>
                    </label>
                  ))}
                </fieldset>
              )}
              {leadOptions.length > 1 && (
                <details className="rounded-[6px] border border-ui-divider px-3 py-2 text-[13px]">
                  <summary className="cursor-pointer font-medium">Main e-mail / phone from… <span className={MUTED}>(optional)</span></summary>
                  <div className="mt-2 flex flex-col gap-1">
                    {leadOptions.map(c => (
                      <label key={c.id} className="flex items-center gap-2">
                        <input type="radio" name="lead" checked={c.id === kept?.id} onChange={() => setKeep(c.id)} />
                        <span>{c.person ?? c.name} — {[c.email, c.phone].filter(Boolean).join(' · ')}</span>
                      </label>
                    ))}
                  </div>
                </details>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <div className={H}>Opportunities ({opps.length})</div>
              <div className={LIST}>{opps.length ? opps.map(d => (
                <div key={d.id} className={ITEM}><span className="truncate">{d.title}</span><span className={cn('shrink-0', MUTED)}>{stageText(d.stage)}</span></div>
              )) : <span className={cn('text-[12px]', MUTED)}>None</span>}</div>
              <div className={H}>Potentials ({pots.length})</div>
              <div className={LIST}>{pots.length ? pots.map(d => (
                <div key={d.id} className={ITEM}><span className="truncate">{d.title}</span><span className={cn('shrink-0', MUTED)}>{stageText(d.stage)}</span></div>
              )) : <span className={cn('text-[12px]', MUTED)}>None</span>}</div>
              <div className={H}>Projects ({projectIds.length})</div>
              <div className={LIST}>{projectIds.length ? projectIds.map(id => (
                <div key={id} className={ITEM}><span className="truncate">{projects[id]?.code ?? '—'} {projects[id]?.name ?? ''}</span><span className={cn('shrink-0', MUTED)}>{projects[id]?.current_stage ?? ''}</span></div>
              )) : <span className={cn('text-[12px]', MUTED)}>None</span>}</div>
              <div className={H}>Contacts ({existingContacts.length + adding.length}) · tick Primary — more than one is fine</div>
              <div className={LIST}>
                {[...existingContacts.map(x => ({ k: x.id, name: x.name, sub: x.email ?? x.phone ?? '', isNew: false })),
                  ...adding.map(p => ({ k: `new:${p.key}`, name: p.name, sub: p.email ?? p.phone ?? '', isNew: true }))].map(x => (
                  <div key={x.k} className={ITEM}>
                    <span className="min-w-0 truncate">{x.name} {x.isNew && <ToneChip tone="success">New</ToneChip>} <span className={MUTED}>{x.sub}</span></span>
                    <label className="flex shrink-0 items-center gap-1.5">
                      <Checkbox checked={primaries.has(x.k)} onCheckedChange={() => togglePrimary(x.k)} aria-label={`${x.name} is a primary contact`} /> Primary
                    </label>
                  </div>
                ))}
                {existingContacts.length + adding.length === 0 && <span className={cn('text-[12px]', MUTED)}>None</span>}
              </div>
            </div>
          </div>

          {warnings.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold">Check before merging</span>
              {warnings.map(w => <InlineNotice key={w} tone="error">{w}</InlineNotice>)}
            </div>
          )}
          <p className={cn('m-0 text-[12px]', MUTED)}>
            Also moved: their locations, needs, files, e-mails and campaign answers. The other records are hidden, not deleted — Fix history → Undo brings everything back.
          </p>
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

const ROLE_LABEL: Record<string, string> = { architect: 'Architect', contractor: 'Contractor', other: 'Partner' };
export const partnerLabel = (r: string | null | undefined) => (r ? ROLE_LABEL[r] ?? 'Partner' : null);

/**
 * Client panel → the architects / contractors it works with (or, on a partner's own panel, the clients
 * it works with). Partners stay their own records; one can work with several clients. Editing needs edit.crm_fix.
 */
export function PartnersSection({ c, data }: { c: HubCustomer; data: HubPayload }) {
  const router = useRouter();
  const canEdit = !!data.fix;
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const links = c.partner ? data.partnerLinks.filter(l => l.partner === c.id) : data.partnerLinks.filter(l => l.client === c.id);
  if (!links.length && (!canEdit || c.partner)) return null;
  const linked = new Set(links.map(l => l.partner));
  const options = data.partners.filter(p => p.id !== c.id && !linked.has(p.id));

  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setError(null);
    const err = await post(body);
    setBusy(null);
    if (err) setError(err); else { setPick(''); router.refresh(); }
  };
  const add = () => {
    const p = data.partners.find(x => x.id === pick);
    if (p) run('add', { action: 'link_partner', client: c.id, partner: p.id, role: p.role });
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[12px] font-semibold uppercase tracking-wide text-ui-text-secondary">
        {c.partner ? `Works with (${links.length})` : `Architects & contractors (${links.length})`}
      </div>
      {links.map(l => (
        <div key={l.id} className="flex items-center justify-between gap-3 rounded-[6px] border border-ui-divider px-3 py-2 text-[13px]">
          <span className="min-w-0 truncate">
            <span className="font-medium">{c.partner ? l.clientName : l.partnerName}</span>{' '}
            {!c.partner && <ToneChip tone="n2">{partnerLabel(l.role)}</ToneChip>}
          </span>
          {canEdit && (
            <Button size="sm" variant="ghost" disabled={busy === l.id} onClick={() => run(l.id, { action: 'unlink_partner', id: l.id })}>
              {busy === l.id ? 'Removing…' : 'Remove'}
            </Button>
          )}
        </div>
      ))}
      {canEdit && !c.partner && (
        <div className="flex gap-2">
          <select className={FIELD_CLS} value={pick} onChange={e => setPick(e.target.value)} aria-label="Architect or contractor to add">
            <option value="">Add an architect / contractor…</option>
            {options.map(p => <option key={p.id} value={p.id}>{p.name} — {partnerLabel(p.role)}</option>)}
          </select>
          <Button size="sm" disabled={!pick || busy === 'add'} onClick={add}>{busy === 'add' ? 'Adding…' : 'Add'}</Button>
        </div>
      )}
      {error && <InlineNotice tone="error">{error}</InlineNotice>}
    </div>
  );
}
