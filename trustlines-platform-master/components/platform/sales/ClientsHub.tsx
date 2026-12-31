'use client';

// Sales → Clients & Leads. One page, five views of the same CRM data with one filter bar that
// stays when the tab changes (pick "Teddy's Market", then flip Clients → Opportunities).
// Filters live in the URL, so a link opens the same list; saved views stay in this browser.

import { useEffect, useMemo, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Bookmark, Building2, ExternalLink, GitMerge, Mail, Phone, Search, Tag, Users, Wrench, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { InlineNotice } from '@/components/ui/inline-notice';
import { BrandModal, FixPanel, MergeClientsModal, PartnersSection, partnerLabel } from '@/components/platform/sales/CrmFixer';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { DateInput } from '@/components/ui/date-input';
import { EmptyState } from '@/components/ui/empty-state';
import { ToneChip } from '@/components/ui/tone-chip';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { PageHeading } from '@/components/platform/shared/PageHeading';
import { formatDate } from '@/lib/formatDate';
import { OPPORTUNITY_STAGE_LABEL } from '@/lib/marketing/classification';
import { isStale, stageRank, type HubCustomer, type HubDeal } from '@/lib/sales/clientsHub';
import type { HubPayload } from '@/lib/sales/clientsHubServer';
import { cn } from '@/lib/utils';

type Tab = 'clients' | 'leads' | 'opportunities' | 'potentials' | 'brands';
const TABS: Tab[] = ['clients', 'leads', 'opportunities', 'potentials', 'brands'];
const TAB_LABEL: Record<Tab, string> = { clients: 'Clients', leads: 'Leads', opportunities: 'Opportunities', potentials: 'Potentials', brands: 'Brands' };
const PAGE = 150;
const VIEWS_KEY = 'sales-clients:views';
const FILTER_KEYS = ['q', 'brand', 'region', 'owner', 'stage', 'from', 'to', 'stale', 'unbranded', 'project', 'open'] as const;

const MUTED = 'text-ui-text-secondary';
const TH = 'px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-ui-text-secondary';
const TD = 'px-3 py-2 align-top text-[13px]';

function stageLabel(s: string | null): string {
  if (!s) return '—';
  if (s === 'potential') return 'Potential';
  const known = (OPPORTUNITY_STAGE_LABEL as Record<string, string>)[s];
  if (known) return known;
  const t = s.replace(/_/g, ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// CRM region codes (ClickUp lists) → the short names used on the dashboard.
const REGION_LABEL: Record<string, string> = { TLINES_NE: 'NE', TLINES_SE: 'SE', TLINES_NW: 'NW', CVW: 'West', TLINES_HQ: 'HQ' };
const regionLabel = (r: string | null) => (r ? REGION_LABEL[r] ?? r : '—');

function stageTone(s: string | null): string {
  if (s === 'closed_won') return 'success';
  if (s === 'working_on_it_trust') return 't4';
  if (s === 'closed_lost') return 'danger';
  if (s === 'on_hold') return 'n3';
  return 'info';
}
function money(v: number | null, cur: string | null) {
  if (v == null) return '—';
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 0 }).format(v); }
  catch { return `${Math.round(v).toLocaleString('en-US')} ${cur ?? ''}`; }
}
const inRange = (d: string | null, from: string, to: string) =>
  !!d && (!from || d.slice(0, 10) >= from) && (!to || d.slice(0, 10) <= to);
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`]/g, '');

type SavedView = { name: string; query: string };
function readViews(): SavedView[] {
  try { return JSON.parse(localStorage.getItem(VIEWS_KEY) ?? '[]') as SavedView[]; } catch { return []; }
}

export function ClientsHub({ data, canOpenContact }: { data: HubPayload; canOpenContact: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const f = useMemo(() => Object.fromEntries(FILTER_KEYS.map(k => [k, sp.get(k) ?? ''])) as Record<(typeof FILTER_KEYS)[number], string>, [sp]);
  const tab = (TABS.includes(sp.get('tab') as Tab) ? sp.get('tab') : 'clients') as Tab;
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [views, setViews] = useState<SavedView[]>([]);
  // Fix data (edit.crm_fix): tick rows, then merge clients / set a brand name.
  const canFix = !!data.fix || data.fixNeedsMigration;
  const [fixMode, setFixMode] = useState(false);
  const [selC, setSelC] = useState<Set<string>>(new Set());
  const [selB, setSelB] = useState<Set<string>>(new Set());
  const [mergeOpen, setMergeOpen] = useState(false);
  const [brandOpen, setBrandOpen] = useState(false);
  const flip = (set: Set<string>, id: string) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n; };
  useEffect(() => { setViews(readViews()); }, []);

  const setParams = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    setLimit(PAGE);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }, [sp, router, pathname]);

  const owner = (id: string | null) => (id ? data.owners[id] ?? '—' : '—');
  // No deal has an owner yet (the ClickUp import never filled it): hide the column and filter until one does.
  const showOwner = Object.keys(data.owners).length > 0;
  const customerById = useMemo(() => new Map(data.customers.map(c => [c.id, c])), [data.customers]);
  const dealsByCustomer = useMemo(() => {
    const m = new Map<string, HubDeal[]>();
    for (const d of data.deals) if (d.prospectId) (m.get(d.prospectId) ?? m.set(d.prospectId, []).get(d.prospectId)!).push(d);
    return m;
  }, [data.deals]);

  // ── Filtering ────────────────────────────────────────────────────────────────────────────────
  const q = norm(f.q.trim());
  const customerMatches = useCallback((c: HubCustomer, kind: 'client' | 'lead') => {
    if (c.kind !== kind) return false;
    const ds = dealsByCustomer.get(c.id) ?? [];
    if (q) {
      const hay = norm([c.name, c.person, c.email, c.phone, ...c.brands, ...ds.map(d => `${d.title} ${d.code ?? ''}`),
        ...(data.contacts[c.id] ?? []).map(x => `${x.name} ${x.email ?? ''} ${x.phone ?? ''}`)].filter(Boolean).join(' '));
      if (!hay.includes(q)) return false;
    }
    if (f.brand && !c.brandKeys.includes(f.brand)) return false;
    if (f.region && c.region !== f.region) return false;
    if (f.owner && c.ownerId !== f.owner && !ds.some(d => d.ownerId === f.owner)) return false;
    if (f.stage && c.furthestStage !== f.stage) return false;
    if ((f.from || f.to) && !inRange(c.lastActivity, f.from, f.to)) return false;
    if (f.unbranded && c.brandKeys.length) return false;
    if (f.project && c.activeProjects === 0) return false;
    if (f.stale && !ds.some(d => d.open && isStale(d.lastActivity))) return false;
    return true;
  }, [q, f, dealsByCustomer, data.contacts]);

  const dealMatches = useCallback((d: HubDeal, kind: HubDeal['kind']) => {
    if (d.kind !== kind) return false;
    if (q && !norm(`${d.title} ${d.customer} ${d.brand ?? ''} ${d.code ?? ''}`).includes(q)) return false;
    if (f.brand && d.brandKey !== f.brand) return false;
    if (f.region && d.region !== f.region) return false;
    if (f.owner && d.ownerId !== f.owner) return false;
    if (f.stage && d.stage !== f.stage) return false;
    if ((f.from || f.to) && !inRange(d.date, f.from, f.to)) return false;
    if (f.unbranded && d.brandKey) return false;
    if (f.project && !d.projectId) return false;
    if (f.open && !d.open) return false;
    if (f.stale && !(d.open && isStale(d.lastActivity))) return false;
    return true;
  }, [q, f]);

  const clients = useMemo(() => data.customers.filter(c => customerMatches(c, 'client')), [data.customers, customerMatches]);
  const leads = useMemo(() => data.customers.filter(c => customerMatches(c, 'lead')), [data.customers, customerMatches]);
  const opps = useMemo(() => data.deals.filter(d => dealMatches(d, 'opportunity')).sort((a, b) => b.date.localeCompare(a.date)), [data.deals, dealMatches]);
  const pots = useMemo(() => data.deals.filter(d => dealMatches(d, 'potential')).sort((a, b) => b.date.localeCompare(a.date)), [data.deals, dealMatches]);
  const brands = useMemo(() => data.brands.filter(b => (!q || norm(`${b.name} ${b.variants.join(' ')}`).includes(q)) && (!f.brand || b.key === f.brand)), [data.brands, q, f.brand]);
  const counts: Record<Tab, number> = { clients: clients.length, leads: leads.length, opportunities: opps.length, potentials: pots.length, brands: brands.length };

  // ── Filter options ───────────────────────────────────────────────────────────────────────────
  const brandOptions = useMemo(() => [{ value: '', label: 'All brands' }, ...data.brands.map(b => ({ value: b.key, label: b.name }))], [data.brands]);
  const regionOptions = useMemo(() => {
    const r = [...new Set([...data.customers.map(c => c.region), ...data.deals.map(d => d.region)].filter(Boolean) as string[])].sort();
    return [{ value: '', label: 'All regions' }, ...r.map(x => ({ value: x, label: regionLabel(x) }))];
  }, [data.customers, data.deals]);
  const ownerOptions = useMemo(() => [{ value: '', label: 'All owners' },
    ...Object.entries(data.owners).sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }))], [data.owners]);
  const stageOptions = useMemo(() => {
    const src = tab === 'opportunities' ? data.deals.filter(d => d.kind === 'opportunity').map(d => d.stage)
      : tab === 'potentials' ? data.deals.filter(d => d.kind === 'potential').map(d => d.stage)
      : data.customers.filter(c => c.kind === (tab === 'leads' ? 'lead' : 'client')).map(c => c.furthestStage);
    const s = [...new Set(src.filter(Boolean) as string[])].sort((a, b) => stageRank(a) - stageRank(b) || a.localeCompare(b));
    return [{ value: '', label: tab === 'clients' || tab === 'leads' ? 'Any furthest stage' : 'All stages' }, ...s.map(x => ({ value: x, label: stageLabel(x) }))];
  }, [tab, data.deals, data.customers]);

  const anyFilter = FILTER_KEYS.some(k => f[k]);
  const saveView = () => {
    const name = window.prompt('Name this view');
    if (!name?.trim()) return;
    const next = [...views.filter(v => v.name !== name.trim()), { name: name.trim(), query: sp.toString() }];
    localStorage.setItem(VIEWS_KEY, JSON.stringify(next));
    setViews(next);
  };
  const removeView = (name: string) => {
    const next = views.filter(v => v.name !== name);
    localStorage.setItem(VIEWS_KEY, JSON.stringify(next));
    setViews(next);
  };
  const toggle = (k: (typeof FILTER_KEYS)[number]) => setParams({ [k]: f[k] ? null : '1' });

  const open = openId ? customerById.get(openId) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeading trail="Sales & Marketing" title="Clients & Leads"
        subtitle="Every person and company Sales works with — Clients have a won deal or a project, Leads don't yet. Brand spellings are grouped."
        actions={canFix ? (
          <Button variant={fixMode ? 'primary' : 'outline'} aria-pressed={fixMode} onClick={() => { setFixMode(m => !m); setSelC(new Set()); setSelB(new Set()); }}>
            <Wrench size={14} /> {fixMode ? 'Done fixing' : 'Fix data'}
          </Button>
        ) : undefined} />

      {fixMode && data.fixNeedsMigration && (
        <InlineNotice tone="error">Fix data needs migration 201 (brands and merges). Run it in Supabase, then reload this page.</InlineNotice>
      )}
      {fixMode && data.fix && (
        <FixPanel data={data}
          onReviewClients={ids => { setSelC(new Set(ids)); setMergeOpen(true); }}
          onReviewBrands={keys => { setSelB(new Set(keys)); setBrandOpen(true); }} />
      )}
      {fixMode && data.fix && (selC.size > 0 || selB.size > 0) && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-[8px] border border-primary-700 bg-ui-selected-bg px-3 py-2 text-[13px]">
          {selC.size > 0 && <>
            <span className="font-medium">{selC.size} client{selC.size === 1 ? '' : 's'} / lead{selC.size === 1 ? '' : 's'} ticked</span>
            <Button size="sm" disabled={selC.size < 2} onClick={() => setMergeOpen(true)}><GitMerge size={13} /> Merge clients</Button>
          </>}
          {selB.size > 0 && <>
            <span className="font-medium">{selB.size} brand{selB.size === 1 ? '' : 's'} ticked</span>
            <Button size="sm" onClick={() => setBrandOpen(true)}><Tag size={13} /> {selB.size > 1 ? 'Merge brands' : 'Set brand name'}</Button>
          </>}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { setSelC(new Set()); setSelB(new Set()); }}><X size={13} /> Clear ticks</Button>
        </div>
      )}

      <Tabs value={tab} onValueChange={v => { setParams({ tab: v === 'clients' ? null : String(v), stage: null }); }}>
        <TabsList>
          {TABS.map(t => <TabsTrigger key={t} value={t}>{TAB_LABEL[t]} <span className={cn('ml-1.5', MUTED)}>{counts[t]}</span></TabsTrigger>)}
        </TabsList>
      </Tabs>

      {/* Filter bar — shared by every tab */}
      <div className="flex flex-col gap-2 rounded-[8px] border border-ui-divider bg-ui-surface-elevated p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[260px] flex-1">
            <span className="sr-only">Search</span>
            <Search size={14} className={cn('pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2', MUTED)} aria-hidden />
            <input
              key={f.q}
              defaultValue={f.q}
              placeholder="Search name, brand, contact, phone, e-mail, project #…"
              onKeyDown={e => { if (e.key === 'Enter') setParams({ q: (e.target as HTMLInputElement).value.trim() || null }); }}
              onBlur={e => { if (e.target.value.trim() !== f.q) setParams({ q: e.target.value.trim() || null }); }}
              className="h-8 w-full rounded-[6px] border border-ui-divider bg-ui-surface pl-8 pr-2 text-[13px] outline-none focus-visible:outline-2 focus-visible:outline-ui-focus-ring"
            />
          </label>
          <Select className="w-[180px]" options={brandOptions} value={f.brand} onValueChange={v => setParams({ brand: v || null })} />
          <Select className="w-[150px]" options={regionOptions} value={f.region} onValueChange={v => setParams({ region: v || null })} />
          {showOwner && <Select className="w-[160px]" options={ownerOptions} value={f.owner} onValueChange={v => setParams({ owner: v || null })} />}
          {tab !== 'brands' && <Select className="w-[180px]" options={stageOptions} value={f.stage} onValueChange={v => setParams({ stage: v || null })} />}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab !== 'brands' && <>
            <span className={cn('text-[12px]', MUTED)}>{tab === 'clients' || tab === 'leads' ? 'Last activity' : 'Date'}</span>
            <DateInput className="w-[140px]" value={f.from} onChange={e => setParams({ from: e.target.value || null })} aria-label="From date" />
            <span className={MUTED}>–</span>
            <DateInput className="w-[140px]" value={f.to} onChange={e => setParams({ to: e.target.value || null })} aria-label="To date" />
            <span className="mx-1 h-5 w-px bg-ui-divider" aria-hidden />
            <Button size="sm" variant={f.stale ? 'primary' : 'outline'} aria-pressed={!!f.stale} onClick={() => toggle('stale')}
              title={`An open deal with no activity for 30+ days`}>Needs follow-up</Button>
            <Button size="sm" variant={f.unbranded ? 'primary' : 'outline'} aria-pressed={!!f.unbranded} onClick={() => toggle('unbranded')}>Unbranded</Button>
            <Button size="sm" variant={f.project ? 'primary' : 'outline'} aria-pressed={!!f.project} onClick={() => toggle('project')}>
              {tab === 'clients' || tab === 'leads' ? 'Has open project' : 'Has project'}</Button>
            {(tab === 'opportunities' || tab === 'potentials') &&
              <Button size="sm" variant={f.open ? 'primary' : 'outline'} aria-pressed={!!f.open} onClick={() => toggle('open')}>Open only</Button>}
          </>}
          <div className="ml-auto flex items-center gap-2">
            {anyFilter && <Button size="sm" variant="ghost" onClick={() => setParams(Object.fromEntries(FILTER_KEYS.map(k => [k, null])))}><X size={13} /> Clear</Button>}
            <Button size="sm" variant="secondary" onClick={saveView}><Bookmark size={13} /> Save view</Button>
          </div>
        </div>
        {views.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn('text-[12px]', MUTED)}>Saved views:</span>
            {views.map(v => (
              <span key={v.name} className="inline-flex items-center rounded-[6px] border border-ui-divider bg-ui-surface text-[12px]">
                <button type="button" className="px-2 py-0.5 hover:underline" onClick={() => router.replace(`${pathname}?${v.query}`, { scroll: false })}>{v.name}</button>
                <button type="button" aria-label={`Remove view ${v.name}`} className={cn('px-1', MUTED)} onClick={() => removeView(v.name)}><X size={11} /></button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Lists */}
      <div className="overflow-x-auto rounded-[8px] border border-ui-divider bg-ui-surface-elevated">
        {tab === 'clients' || tab === 'leads' ? (
          <CustomerTable rows={(tab === 'clients' ? clients : leads).slice(0, limit)} kind={tab === 'clients' ? 'client' : 'lead'}
            owner={showOwner ? owner : null} onOpen={setOpenId} deals={dealsByCustomer}
            select={fixMode && data.fix ? { has: id => selC.has(id), toggle: id => setSelC(s => flip(s, id)) } : null} />
        ) : tab === 'brands' ? (
          <table className="w-full">
            <thead className="border-b border-ui-divider"><tr>
              {fixMode && data.fix && <th className={cn(TH, 'w-10')}><span className="sr-only">Tick</span></th>}
              <th className={TH}>Brand</th><th className={TH}>Written as</th><th className={TH}>Clients</th>
              <th className={TH}>Opportunities</th><th className={TH}>Potentials</th><th className={TH}>Projects</th><th className={TH}>Open deals</th>
            </tr></thead>
            <tbody>
              {brands.slice(0, limit).map(b => (
                <tr key={b.key} className="cursor-pointer border-b border-ui-divider last:border-0 hover:bg-ui-selected-bg"
                  onClick={() => setParams({ tab: null, brand: b.key })} tabIndex={0}
                  onKeyDown={e => { if (e.key === 'Enter') setParams({ tab: null, brand: b.key }); }}>
                  {fixMode && data.fix && (
                    <td className={TD} onClick={e => e.stopPropagation()}>
                      <Checkbox checked={selB.has(b.key)} onCheckedChange={() => setSelB(s => flip(s, b.key))} aria-label={`Tick ${b.name}`} />
                    </td>
                  )}
                  <td className={cn(TD, 'font-medium text-ui-heading')}>{b.name}{b.official && <ToneChip tone="success" className="ml-1.5">Official</ToneChip>}</td>
                  <td className={cn(TD, MUTED)}>{b.variants.length > 1 ? b.variants.join(' · ') : '—'}</td>
                  <td className={TD}>{b.clients}</td><td className={TD}>{b.opps}</td><td className={TD}>{b.pots}</td>
                  <td className={TD}>{b.projects}</td><td className={TD}>{b.open}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <DealTable rows={(tab === 'opportunities' ? opps : pots).slice(0, limit)} kind={tab === 'opportunities' ? 'opportunity' : 'potential'}
            showValue={data.canSeeValues} owner={showOwner ? owner : null} onOpen={id => id && setOpenId(id)} />
        )}
        {counts[tab] === 0 && (
          <EmptyState size="md" icon={<Users size={20} />} title={`No ${TAB_LABEL[tab].toLowerCase()} match`}
            description={anyFilter ? 'Try removing a filter.' : 'Nothing here yet.'} />
        )}
        {counts[tab] > limit && (
          <div className="flex justify-center border-t border-ui-divider p-3">
            <Button size="sm" variant="secondary" onClick={() => setLimit(l => l + PAGE)}>Show more ({counts[tab] - limit} left)</Button>
          </div>
        )}
      </div>

      {data.fix && <>
        <MergeClientsModal open={mergeOpen} onClose={() => { setMergeOpen(false); setSelC(new Set()); }}
          customers={data.customers.filter(c => selC.has(c.id))} deals={dealsByCustomer} contacts={data.contacts} projects={data.projects} />
        <BrandModal open={brandOpen} onClose={() => { setBrandOpen(false); setSelB(new Set()); }}
          brands={data.brands.filter(b => selB.has(b.key))} />
      </>}

      <Sheet open={!!open} onOpenChange={o => { if (!o) setOpenId(null); }}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-[640px]">
          {open && <CustomerPanel c={open} deals={dealsByCustomer.get(open.id) ?? []} data={data} owner={showOwner ? owner : null}
            canOpenContact={canOpenContact} onBrand={k => { setOpenId(null); setParams({ brand: k }); }} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function CustomerTable({ rows, kind, owner, onOpen, deals, select }: {
  rows: HubCustomer[]; kind: 'client' | 'lead'; owner: ((id: string | null) => string) | null; onOpen: (id: string) => void; deals: Map<string, HubDeal[]>;
  select: { has: (id: string) => boolean; toggle: (id: string) => void } | null;
}) {
  if (!rows.length) return null;
  return (
    <table className="w-full">
      <thead className="border-b border-ui-divider"><tr>
        {select && <th className={cn(TH, 'w-10')}><span className="sr-only">Tick</span></th>}
        <th className={TH}>{kind === 'client' ? 'Client' : 'Lead'}</th><th className={TH}>Brands</th>
        {kind === 'client' ? <><th className={TH}>Projects</th><th className={TH}>Open opps</th><th className={TH}>Last win</th></>
          : <><th className={TH}>Potentials</th><th className={TH}>Opportunities</th><th className={TH}>Furthest stage</th></>}
        <th className={TH}>Last activity</th><th className={TH}>Region</th>{owner && <th className={TH}>Owner</th>}
      </tr></thead>
      <tbody>
        {rows.map(c => {
          const stale = (deals.get(c.id) ?? []).some(d => d.open && isStale(d.lastActivity));
          return (
            <tr key={c.id} tabIndex={0} onClick={() => onOpen(c.id)} onKeyDown={e => { if (e.key === 'Enter') onOpen(c.id); }}
              className="cursor-pointer border-b border-ui-divider last:border-0 hover:bg-ui-selected-bg">
              {select && (
                <td className={TD} onClick={e => e.stopPropagation()}>
                  <Checkbox checked={select.has(c.id)} onCheckedChange={() => select.toggle(c.id)} aria-label={`Tick ${c.name}`} />
                </td>
              )}
              <td className={TD}>
                <div className="font-medium text-ui-heading">{c.name}{c.partner && <ToneChip tone="n4" className="ml-1.5">{partnerLabel(c.partner)}</ToneChip>}</div>
                {c.person && <div className={cn('text-[12px]', MUTED)}>{c.person}</div>}
              </td>
              <td className={TD}>{c.brands.length ? <span className="flex flex-wrap gap-1">{c.brands.slice(0, 3).map(b => <ToneChip key={b} tone="n2">{b}</ToneChip>)}{c.brands.length > 3 && <span className={MUTED}>+{c.brands.length - 3}</span>}</span> : <span className={MUTED}>—</span>}</td>
              {kind === 'client' ? <>
                <td className={TD}>{c.projects ? `${c.projects}${c.activeProjects ? ` (${c.activeProjects} active)` : ''}` : '—'}</td>
                <td className={TD}>{c.openOpps || '—'}</td>
                <td className={TD}>{formatDate(c.lastWin)}</td>
              </> : <>
                <td className={TD}>{c.potentials || '—'}</td>
                <td className={TD}>{c.opportunities || '—'}</td>
                <td className={TD}>{c.furthestStage ? <ToneChip tone={stageTone(c.furthestStage)}>{stageLabel(c.furthestStage)}</ToneChip> : '—'}</td>
              </>}
              <td className={TD}>{formatDate(c.lastActivity)}{stale && <ToneChip tone="n5" className="ml-1.5">Follow up</ToneChip>}</td>
              <td className={TD}>{regionLabel(c.region)}</td>
              {owner && <td className={TD}>{owner(c.ownerId)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function DealTable({ rows, kind, showValue, owner, onOpen }: {
  rows: HubDeal[]; kind: HubDeal['kind']; showValue: boolean; owner: ((id: string | null) => string) | null; onOpen: (prospectId: string | null) => void;
}) {
  if (!rows.length) return null;
  return (
    <table className="w-full">
      <thead className="border-b border-ui-divider"><tr>
        <th className={TH}>{kind === 'opportunity' ? 'Opportunity' : 'Potential'}</th><th className={TH}>Client / Lead</th><th className={TH}>Brand</th>
        <th className={TH}>Stage</th>{kind === 'opportunity' && showValue && <th className={TH}>Value</th>}
        <th className={TH}>{kind === 'opportunity' ? 'Won / close date' : 'Created'}</th><th className={TH}>Region</th>{owner && <th className={TH}>Owner</th>}
      </tr></thead>
      <tbody>
        {rows.map(d => (
          <tr key={d.id} tabIndex={0} onClick={() => onOpen(d.prospectId)} onKeyDown={e => { if (e.key === 'Enter') onOpen(d.prospectId); }}
            className="cursor-pointer border-b border-ui-divider last:border-0 hover:bg-ui-selected-bg">
            <td className={TD}><div className="font-medium text-ui-heading">{d.title}</div>{d.code && <div className={cn('text-[12px]', MUTED)}>#{d.code}</div>}</td>
            <td className={TD}>{d.customer}</td>
            <td className={TD}>{d.brand ?? <span className={MUTED}>—</span>}</td>
            <td className={TD}><ToneChip tone={stageTone(d.stage)}>{stageLabel(d.stage)}</ToneChip>{d.open && isStale(d.lastActivity) && <ToneChip tone="n5" className="ml-1.5">Follow up</ToneChip>}</td>
            {kind === 'opportunity' && showValue && <td className={TD}>{money(d.value, d.currency)}</td>}
            <td className={TD}>{formatDate(d.date)}</td>
            <td className={TD}>{regionLabel(d.region)}</td>
            {owner && <td className={TD}>{owner(d.ownerId)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CustomerPanel({ c, deals, data, owner, canOpenContact, onBrand }: {
  c: HubCustomer; deals: HubDeal[]; data: HubPayload; owner: ((id: string | null) => string) | null; canOpenContact: boolean; onBrand: (key: string) => void;
}) {
  const opps = deals.filter(d => d.kind === 'opportunity').sort((a, b) => b.date.localeCompare(a.date));
  const pots = deals.filter(d => d.kind === 'potential').sort((a, b) => b.date.localeCompare(a.date));
  const projectIds = [...new Set(opps.map(d => d.projectId).filter(Boolean) as string[])];
  const contacts = data.contacts[c.id] ?? [];
  const section = 'flex flex-col gap-1.5';
  const h = 'text-[12px] font-semibold uppercase tracking-wide text-ui-text-secondary';
  const row = 'flex items-start justify-between gap-3 rounded-[6px] border border-ui-divider px-3 py-2 text-[13px]';

  return (
    <div className="flex flex-col gap-5 p-5">
      <SheetHeader className="p-0">
        <div className="flex items-center gap-2">
          <ToneChip tone={c.kind === 'client' ? 'success' : 'info'}>{c.kind === 'client' ? 'Client' : 'Lead'}</ToneChip>
          {c.partner && <ToneChip tone="n4">{partnerLabel(c.partner)}</ToneChip>}
          {c.region && <span className={cn('text-[12px]', MUTED)}>{regionLabel(c.region)}</span>}
        </div>
        <SheetTitle className="text-[20px]">{c.name}</SheetTitle>
        <SheetDescription>{c.person ?? (c.brands.length ? 'No person name on file' : '')}</SheetDescription>
      </SheetHeader>

      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        {c.email && <a className="inline-flex items-center gap-1 hover:underline" href={`mailto:${c.email}`}><Mail size={13} /> {c.email}</a>}
        {c.phone && <a className="inline-flex items-center gap-1 hover:underline" href={`tel:${c.phone}`}><Phone size={13} /> {c.phone}</a>}
        {owner && <span className={MUTED}>Owner: {owner(c.ownerId)}</span>}
        {canOpenContact && <Link href={`/marketing/prospects/${c.id}`} className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'ml-auto')}><ExternalLink size={13} /> Contact page</Link>}
      </div>

      {c.brands.length > 0 && (
        <div className={section}>
          <div className={h}><Tag size={12} className="mr-1 inline" />Brands</div>
          <div className="flex flex-wrap gap-1.5">
            {c.brandKeys.map((k, i) => <button key={k} type="button" onClick={() => onBrand(k)} title="Show everything for this brand"><ToneChip tone="n2">{c.brands[i]}</ToneChip></button>)}
          </div>
        </div>
      )}

      <div className={section}>
        <div className={h}><Building2 size={12} className="mr-1 inline" />Projects ({projectIds.length})</div>
        {projectIds.length ? projectIds.map(id => {
          const p = data.projects[id];
          return <div key={id} className={row}><span><span className="font-medium">{p?.code ?? '—'}</span> {p?.name ?? ''}</span><span className={MUTED}>{p?.current_stage ?? ''}</span></div>;
        }) : <EmptyState size="sm" title="No project yet." />}
      </div>

      <div className={section}>
        <div className={h}>Opportunities ({opps.length})</div>
        {opps.length ? opps.map(d => (
          <div key={d.id} className={row}>
            <span><span className="font-medium">{d.title}</span>{d.brand && <span className={MUTED}> · {d.brand}</span>}<br />
              <span className={cn('text-[12px]', MUTED)}>{formatDate(d.date)}{data.canSeeValues && d.value != null ? ` · ${money(d.value, d.currency)}` : ''}</span></span>
            <ToneChip tone={stageTone(d.stage)}>{stageLabel(d.stage)}</ToneChip>
          </div>
        )) : <EmptyState size="sm" title="No opportunity." />}
      </div>

      <div className={section}>
        <div className={h}>Potentials ({pots.length})</div>
        {pots.length ? pots.map(d => (
          <div key={d.id} className={row}>
            <span><span className="font-medium">{d.title}</span>{d.brand && <span className={MUTED}> · {d.brand}</span>}<br />
              <span className={cn('text-[12px]', MUTED)}>{formatDate(d.date)}</span></span>
            <ToneChip tone={stageTone(d.stage)}>{stageLabel(d.stage)}</ToneChip>
          </div>
        )) : <EmptyState size="sm" title="No potential." />}
      </div>

      <PartnersSection c={c} data={data} />

      <div className={section}>
        <div className={h}><Users size={12} className="mr-1 inline" />Contacts ({contacts.length})</div>
        {contacts.length ? contacts.map(x => (
          <div key={x.id} className={row}>
            <span><span className="font-medium">{x.name}</span>{x.title && <span className={MUTED}> · {x.title}</span>}{x.is_primary && <ToneChip tone="info" className="ml-1.5">Primary</ToneChip>}</span>
            <span className={cn('text-right text-[12px]', MUTED)}>{x.email}{x.email && x.phone ? <br /> : null}{x.phone}</span>
          </div>
        )) : <EmptyState size="sm" title="No contacts." />}
      </div>
    </div>
  );
}
