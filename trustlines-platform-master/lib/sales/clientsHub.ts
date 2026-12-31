// Sales → Clients & Leads: one place for every person / company Sales works with.
// Pure helpers (no I/O) so the rules are unit-tested; the loader is clientsHubServer.ts.
//
// Rules (GM 31/12/2026, memory customers-brands-plan):
//  - Client = a Prospect with a Closed Won or Working on it Trust opportunity, or a project.
//  - Lead   = a Prospect with a potential / opportunity but none of the above.
//  - Prospects with no deal at all stay in Marketing → Prospects (not listed here).
//  - Brand spellings are grouped ("teddys", "Teddy's", "Teddy's Market" → one brand) until the
//    brand master table exists; a record with a brand is named after it, otherwise after the person.

export const CLIENT_STAGES = new Set(['closed_won', 'working_on_it_trust']);
export const CLOSED_OPP_STAGES = new Set(['closed_won', 'closed_lost']);
export const CLOSED_POT_STATUSES = new Set(['converted', 'lost', 'cancelled']);
export const STALE_DAYS = 30;

// Furthest-first, for "how far did this lead get".
const STAGE_ORDER = [
  'closed_won', 'working_on_it_trust', 'negotiation', 'proposal', 'sales_design', 'discovery',
  'sales_accepted', 'sales_handoff', 'qualified_for_sales', 'marketing_qualification', 'new', 'on_hold', 'closed_lost',
];
export function stageRank(stage: string | null | undefined): number {
  const i = STAGE_ORDER.indexOf(stage ?? '');
  return i < 0 ? STAGE_ORDER.length : i;
}

const NO_BRAND = new Set(['', 'na', 'none', 'unbranded', 'nobrand', 'tbd', 'unknown', 'other', 'null']);

/** Spelling-proof key: "Teddy's Market", "teddys", "TEDDYS MARKET" → "teddys". */
export function brandKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let k = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[’'`]/g, '').replace(/&/g, ' and ')
    .replace(/\b(llc|inc|corp|co|ltd|the|company)\b/g, ' ')
    .replace(/[^a-z0-9]/g, '');
  const stripped = k.replace(/(markets?)$/, '');
  if (stripped.length >= 4) k = stripped;
  return NO_BRAND.has(k) ? null : k;
}

/** How "properly written" a spelling is: an apostrophe and Mixed Case beat "teddys" / "TEDDYS". */
function spellingScore(v: string): number {
  let s = 0;
  if (/[’']/.test(v)) s += 2;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s += 2;
  if (v === v.toLowerCase()) s -= 1;
  if (/^[A-Z0-9]/.test(v)) s += 1;
  return s;
}

/** The spelling shown for a brand: best-written first, then the longest, then the most used. */
export function canonicalSpelling(variants: Record<string, number>): string {
  return Object.entries(variants).sort((a, b) =>
    spellingScore(b[0]) - spellingScore(a[0]) || b[0].length - a[0].length || b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0]?.[0] ?? '';
}

// ── Input rows (what the loader reads) ─────────────────────────────────────────────────────────
export type ProspectIn = {
  id: string; display_name: string | null; person_name: string | null; organization_name: string | null;
  brand_name: string | null; main_email: string | null; main_phone: string | null; region: string | null; owner_id: string | null;
  brand_id?: string | null; business_types?: string[] | null;
};
export type BrandIn = { id: string; name: string; aliases: string[] };
export type OppIn = {
  id: string; prospect_id: string | null; title: string | null; brand: string | null; stage: string;
  estimated_value: number | null; currency: string | null; region: string | null; state: string | null;
  sales_owner_id: string | null; project_id: string | null; expected_close_date: string | null;
  won_at: string | null; closed_at: string | null; created_at: string; updated_at: string | null;
  external_project_code: string | null; brand_id?: string | null;
};
export type PotIn = {
  id: string; prospect_id: string | null; title: string | null; brand: string | null; status: string;
  external_stage_label: string | null; region: string | null; state: string | null; assigned_to: string | null;
  last_contact_at: string | null; created_at: string; updated_at: string | null; external_project_code: string | null;
  brand_id?: string | null;
};
export type ProjectIn = { id: string; code: string | null; name: string | null; current_stage: string | null; closed_deal_date: string | null };
export type ContactIn = { id: string; prospect_id: string; name: string; title: string | null; email: string | null; phone: string | null; is_primary: boolean };

// ── Output rows (what the page shows) ──────────────────────────────────────────────────────────
export type HubBrand = { key: string; official: boolean; name: string; variants: string[]; clients: number; opps: number; pots: number; projects: number; open: number };
export type HubDeal = {
  id: string; kind: 'opportunity' | 'potential'; prospectId: string | null; customer: string; title: string;
  brandKey: string | null; brand: string | null; stage: string; open: boolean; value: number | null; currency: string | null;
  region: string | null; ownerId: string | null; date: string; lastActivity: string; projectId: string | null; code: string | null;
};
export type HubCustomer = {
  id: string; kind: 'client' | 'lead'; name: string; person: string | null; brandKeys: string[]; brands: string[];
  region: string | null; ownerId: string | null; email: string | null; phone: string | null;
  projects: number; activeProjects: number; openOpps: number; potentials: number; opportunities: number;
  furthestStage: string | null; lastWin: string | null; lastActivity: string | null; created: string | null;
  /** Architect / contractor (ClickUp business type): linked to clients, never merged into one. */
  partner: PartnerRole | null;
};

export type PartnerRole = 'architect' | 'contractor';
export function partnerRole(types: string[] | null | undefined): PartnerRole | null {
  const t = (types ?? []).join(' ');
  if (/archit/i.test(t)) return 'architect';
  if (/contract/i.test(t)) return 'contractor';
  return null;
}
export type HubData = {
  customers: HubCustomer[]; deals: HubDeal[]; brands: HubBrand[];
  projects: Record<string, ProjectIn>; contacts: Record<string, ContactIn[]>;
};

const latest = (...d: (string | null | undefined)[]) => d.filter(Boolean).sort().pop() ?? null;
const earliest = (...d: (string | null | undefined)[]) => d.filter(Boolean).sort()[0] ?? null;

export function isStale(lastActivity: string | null, now = Date.now()): boolean {
  if (!lastActivity) return true;
  return now - new Date(lastActivity).getTime() > STALE_DAYS * 86_400_000;
}

/**
 * Which brand a row belongs to. An official brand (migration 201, key "id:<uuid>") wins: by the row's
 * brand_id, or by its text matching the brand's name or any spelling saved on it (so a new ClickUp
 * deal written "teddys" lands on Teddy's Market). Otherwise the spelling-proof text key.
 */
export function brandResolver(brands: BrandIn[]) {
  const byText = new Map<string, string>();
  const names = new Map<string, string>();
  for (const b of brands) {
    const k = `id:${b.id}`;
    names.set(k, b.name);
    for (const s of [b.name, ...(b.aliases ?? [])]) { const t = brandKey(s); if (t && !byText.has(t)) byText.set(t, k); }
  }
  return {
    key(text: string | null | undefined, brandId?: string | null): string | null {
      if (brandId && names.has(`id:${brandId}`)) return `id:${brandId}`;
      const t = brandKey(text);
      return t ? byText.get(t) ?? t : null;
    },
    officialName: (k: string) => names.get(k) ?? null,
  };
}

export function buildHub(input: {
  prospects: ProspectIn[]; opps: OppIn[]; pots: PotIn[]; projects: ProjectIn[]; contacts: ContactIn[]; brands?: BrandIn[];
}): HubData {
  // 1) Brand groups over every spelling we hold.
  const resolve = brandResolver(input.brands ?? []);
  const variants = new Map<string, Record<string, number>>();
  const see = (raw: string | null | undefined, brandId?: string | null) => {
    const k = resolve.key(raw, brandId);
    if (!k) return null;
    const m = variants.get(k) ?? {};
    const v = raw?.trim().replace(/\s+/g, ' ');
    if (v) m[v] = (m[v] ?? 0) + 1;
    variants.set(k, m);
    return k;
  };
  const prospectById = new Map(input.prospects.map(p => [p.id, p]));
  const prospectBrand = new Map(input.prospects.map(p => [p.id, see(p.brand_name, p.brand_id)]));
  const oppBrand = new Map(input.opps.map(o => [o.id, see(o.brand, o.brand_id) ?? (o.prospect_id ? prospectBrand.get(o.prospect_id) ?? null : null)]));
  const potBrand = new Map(input.pots.map(p => [p.id, see(p.brand, p.brand_id) ?? (p.prospect_id ? prospectBrand.get(p.prospect_id) ?? null : null)]));
  const brandName = new Map([...variants].map(([k, v]) => [k, resolve.officialName(k) ?? canonicalSpelling(v)]));
  const projectById = Object.fromEntries(input.projects.map(p => [p.id, p]));

  const personOf = (p: ProspectIn | undefined) =>
    (p?.display_name || p?.person_name || p?.organization_name || '').trim() || null;

  // 2) Deals.
  const deals: HubDeal[] = [];
  for (const o of input.opps) {
    const bk = oppBrand.get(o.id) ?? null;
    const p = o.prospect_id ? prospectById.get(o.prospect_id) : undefined;
    deals.push({
      id: o.id, kind: 'opportunity', prospectId: o.prospect_id, customer: personOf(p) ?? '—',
      title: (o.title || '').trim() || 'Untitled', brandKey: bk, brand: bk ? brandName.get(bk) ?? null : null,
      stage: o.stage, open: !CLOSED_OPP_STAGES.has(o.stage), value: o.estimated_value, currency: o.currency,
      region: o.region || o.state || p?.region || null, ownerId: o.sales_owner_id,
      date: o.won_at || o.closed_at || o.expected_close_date || o.created_at,
      lastActivity: latest(o.updated_at, o.created_at)!, projectId: o.project_id, code: o.external_project_code,
    });
  }
  for (const t of input.pots) {
    const bk = potBrand.get(t.id) ?? null;
    const p = t.prospect_id ? prospectById.get(t.prospect_id) : undefined;
    deals.push({
      id: t.id, kind: 'potential', prospectId: t.prospect_id, customer: personOf(p) ?? '—',
      title: (t.title || '').trim() || 'Untitled', brandKey: bk, brand: bk ? brandName.get(bk) ?? null : null,
      stage: t.external_stage_label || t.status, open: !CLOSED_POT_STATUSES.has(t.status), value: null, currency: null,
      region: t.region || t.state || p?.region || null, ownerId: t.assigned_to, date: t.created_at,
      lastActivity: latest(t.last_contact_at, t.updated_at, t.created_at)!, projectId: null, code: t.external_project_code,
    });
  }

  // 3) Customers (Clients / Leads) from their deals.
  const byProspect = new Map<string, HubDeal[]>();
  for (const d of deals) if (d.prospectId) (byProspect.get(d.prospectId) ?? byProspect.set(d.prospectId, []).get(d.prospectId)!).push(d);
  const oppStage = new Map(input.opps.map(o => [o.id, o.stage]));

  const customers: HubCustomer[] = [];
  for (const [pid, list] of byProspect) {
    const p = prospectById.get(pid);
    if (!p) continue;
    const opps = list.filter(d => d.kind === 'opportunity');
    const pots = list.filter(d => d.kind === 'potential');
    const projectIds = [...new Set(opps.map(d => d.projectId).filter(Boolean) as string[])];
    const isClient = projectIds.length > 0 || opps.some(d => CLIENT_STAGES.has(oppStage.get(d.id) ?? ''));
    // Brands, most used first.
    const counts = new Map<string, number>();
    for (const d of list) if (d.brandKey) counts.set(d.brandKey, (counts.get(d.brandKey) ?? 0) + 1);
    const pb = prospectBrand.get(pid);
    if (pb && !counts.has(pb)) counts.set(pb, 0);
    const brandKeys = [...counts].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const brands = brandKeys.map(k => brandName.get(k) ?? k);
    const person = personOf(p);
    const name = brands[0] ?? person ?? 'Unnamed';
    const furthest = opps.length ? opps.map(d => oppStage.get(d.id) ?? '').sort((a, b) => stageRank(a) - stageRank(b))[0] : null;
    customers.push({
      id: pid, kind: isClient ? 'client' : 'lead', name,
      person: person && brandKey(person) !== brandKeys[0] ? person : null,
      brandKeys, brands, region: p.region || list.find(d => d.region)?.region || null,
      ownerId: opps.find(d => d.ownerId)?.ownerId ?? pots.find(d => d.ownerId)?.ownerId ?? p.owner_id,
      email: p.main_email, phone: p.main_phone,
      projects: projectIds.length,
      activeProjects: projectIds.filter(id => !/complete|closed|done|delivered/i.test(projectById[id]?.current_stage ?? '')).length,
      openOpps: opps.filter(d => d.open).length, potentials: pots.length, opportunities: opps.length,
      furthestStage: furthest || (pots.length ? 'potential' : null),
      lastWin: latest(...opps.filter(d => CLIENT_STAGES.has(oppStage.get(d.id) ?? '')).map(d => d.date)),
      lastActivity: latest(...list.map(d => d.lastActivity)),
      created: earliest(...list.map(d => d.date)),
      partner: partnerRole(p.business_types),
    });
  }
  customers.sort((a, b) => a.name.localeCompare(b.name));

  // 4) Brands.
  const brands: HubBrand[] = [...variants].map(([key, v]) => {
    const ds = deals.filter(d => d.brandKey === key);
    return {
      key, official: key.startsWith('id:'), name: brandName.get(key)!, variants: Object.keys(v).sort(),
      clients: customers.filter(c => c.brandKeys.includes(key)).length,
      opps: ds.filter(d => d.kind === 'opportunity').length, pots: ds.filter(d => d.kind === 'potential').length,
      projects: new Set(ds.map(d => d.projectId).filter(Boolean)).size, open: ds.filter(d => d.open).length,
    };
  }).filter(b => b.opps + b.pots > 0).sort((a, b) => a.name.localeCompare(b.name));

  const contacts: Record<string, ContactIn[]> = {};
  for (const c of input.contacts) if (byProspect.has(c.prospect_id)) (contacts[c.prospect_id] ??= []).push(c);
  for (const list of Object.values(contacts)) list.sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.name.localeCompare(b.name));

  return { customers, deals, brands, projects: projectById, contacts };
}
