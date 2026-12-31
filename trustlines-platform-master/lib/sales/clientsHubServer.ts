import { buildHub, partnerRole, type PartnerRole, type BrandIn, type ContactIn, type HubData, type OppIn, type PotIn, type ProjectIn, type ProspectIn } from './clientsHub';

// Reads everything the Clients & Leads page shows, in a fixed number of queries (no N+1):
// every live opportunity + potential, then the prospects / projects / contacts they point at.
// Bounded: ~600 opportunities and ~250 potentials today; LIMIT keeps a runaway table in check.
// Works before migration 201 too (no brands table / brand_id yet): those parts are just empty.
const LIMIT = 10000;
const CHUNK = 200;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function inChunks<T>(admin: any, table: string, cols: string, col: string, ids: string[]): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await admin.from(table).select(cols).in(col, ids.slice(i, i + CHUNK)).limit(LIMIT);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
  }
  return out;
}

/** Select with the migration-201 columns, or without them when the migration isn't applied yet. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function selectLive(admin: any, table: string, cols: string, extra: string) {
  const first = await admin.from(table).select(`${cols}, ${extra}`).is('deleted_at', null).limit(LIMIT);
  if (!first.error) return first;
  if (!/brand_id|does not exist|schema cache/i.test(first.error.message)) return first;
  return admin.from(table).select(cols).is('deleted_at', null).limit(LIMIT);
}

export type FixEntry = { id: string; kind: 'client' | 'brand'; label: string | null; at: string; by: string | null; undone: boolean; moved: number };
export type PartnerLink = { id: string; client: string; clientName: string; partner: string; partnerName: string; role: string };
export type HubPayload = HubData & {
  owners: Record<string, string>; canSeeValues: boolean;
  /** Architects / contractors (for the link picker) and their links to clients (migration 203; empty before it). */
  partners: { id: string; name: string; role: PartnerRole }[]; partnerLinks: PartnerLink[];
  /** Data fixer (edit.crm_fix): null when the person may not fix, or migration 201 isn't applied. */
  fix: { history: FixEntry[] } | null; fixNeedsMigration: boolean;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadClientsHub(admin: any, opts: { canSeeValues: boolean; canFix: boolean }): Promise<HubPayload> {
  const [oppRes, potRes, brandRes] = await Promise.all([
    selectLive(admin, 'opportunities',
      'id, prospect_id, title, brand, stage, estimated_value, currency, region, state, sales_owner_id, project_id, expected_close_date, won_at, closed_at, created_at, updated_at, external_project_code',
      'brand_id'),
    selectLive(admin, 'prospect_potentials',
      'id, prospect_id, title, brand, status, external_stage_label, region, state, assigned_to, last_contact_at, created_at, updated_at, external_project_code',
      'brand_id'),
    admin.from('brands').select('id, name, aliases').is('deleted_at', null).limit(LIMIT),
  ]);
  if (oppRes.error) throw new Error(`opportunities: ${oppRes.error.message}`);
  if (potRes.error) throw new Error(`potentials: ${potRes.error.message}`);
  const migrated = !brandRes.error;
  const brands = (brandRes.data ?? []) as BrandIn[];
  const opps = (oppRes.data ?? []) as OppIn[];
  const pots = (potRes.data ?? []) as PotIn[];

  const prospectIds = [...new Set([...opps, ...pots].map(d => d.prospect_id).filter(Boolean) as string[])];
  const projectIds = [...new Set(opps.map(o => o.project_id).filter(Boolean) as string[])];

  const prospectCols = 'id, display_name, person_name, organization_name, brand_name, main_email, main_phone, region, owner_id, business_types, deleted_at'
    + (migrated ? ', brand_id' : '');
  const [prospectsRaw, projects, contacts] = await Promise.all([
    inChunks<ProspectIn & { deleted_at: string | null }>(admin, 'prospects', prospectCols, 'id', prospectIds),
    inChunks<ProjectIn>(admin, 'projects', 'id, code, name, current_stage, closed_deal_date', 'id', projectIds),
    inChunks<ContactIn>(admin, 'prospect_contacts', 'id, prospect_id, name, title, email, phone, is_primary', 'prospect_id', prospectIds),
  ]);
  const prospects = prospectsRaw.filter(p => !p.deleted_at);

  const hub = buildHub({ prospects, opps, pots, projects, contacts, brands });
  const { partners, partnerLinks } = await loadPartners(admin);
  // Deal values leave the server only for people with the switch on (view.sales_deal_values).
  if (!opts.canSeeValues) for (const d of hub.deals) { d.value = null; d.currency = null; }

  let fix: HubPayload['fix'] = null;
  if (opts.canFix && migrated) {
    const { data } = await admin.from('crm_merges').select('id, kind, label, created_at, created_by, undone_at, before')
      .order('created_at', { ascending: false }).limit(30);
    const rows = (data ?? []) as { id: string; kind: 'client' | 'brand'; label: string | null; created_at: string; created_by: string | null; undone_at: string | null; before: Record<string, unknown> }[];
    fix = {
      history: rows.map(r => ({
        id: r.id, kind: r.kind, label: r.label, at: r.created_at, by: r.created_by, undone: !!r.undone_at,
        moved: Object.entries(r.before ?? {}).filter(([k]) => !k.startsWith('_'))
          .reduce((s, [, v]) => s + Object.keys((v as Record<string, unknown>) ?? {}).length, 0),
      })),
    };
  }

  const ownerIds = new Set([...hub.deals.map(d => d.ownerId), ...hub.customers.map(c => c.ownerId)].filter(Boolean) as string[]);
  const fixerIds = (fix?.history.map(h => h.by) ?? []).filter(Boolean) as string[];
  const people = await inChunks<{ id: string; full_name: string | null }>(admin, 'profiles', 'id, full_name', 'id', [...new Set([...ownerIds, ...fixerIds])]);
  const nameOf = new Map(people.map(p => [p.id, p.full_name || 'Unnamed']));
  const owners = Object.fromEntries([...ownerIds].map(id => [id, nameOf.get(id) ?? 'Unnamed']));
  // History shows who made each fix by name.
  if (fix) for (const h of fix.history) h.by = h.by ? nameOf.get(h.by) ?? null : null;

  return { ...hub, owners, canSeeValues: opts.canSeeValues, partners, partnerLinks, fix, fixNeedsMigration: opts.canFix && !migrated };
}

// ClickUp business types that mark an architect / contractor.
const PARTNER_TYPES = ['architects', 'Architects', 'architect', 'Architect', 'Contractors', 'contractors', 'Contractor', 'contractor'];

// Architects / contractors and the clients they work with (prospect_partner_links, migration 203).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadPartners(admin: any): Promise<Pick<HubPayload, 'partners' | 'partnerLinks'>> {
  // Filtered in the query: the table holds 2000+ typed prospects and a page stops at 1000 rows.
  const { data: rows } = await admin.from('prospects').select('id, display_name, business_types')
    .is('deleted_at', null).overlaps('business_types', PARTNER_TYPES).limit(LIMIT);
  const partners = ((rows ?? []) as { id: string; display_name: string | null; business_types: string[] | null }[])
    .map(r => ({ id: r.id, name: r.display_name || 'Unnamed', role: partnerRole(r.business_types) }))
    .filter((r): r is { id: string; name: string; role: PartnerRole } => !!r.role)
    .sort((a, b) => a.name.localeCompare(b.name));
  const { data: links, error } = await admin.from('prospect_partner_links')
    .select('id, prospect_id, partner_prospect_id, role').is('deleted_at', null).limit(LIMIT);
  if (error || !links?.length) return { partners, partnerLinks: [] };
  const ls = links as { id: string; prospect_id: string; partner_prospect_id: string; role: string }[];
  const ids = [...new Set(ls.flatMap(l => [l.prospect_id, l.partner_prospect_id]))];
  const named = await inChunks<{ id: string; display_name: string | null; deleted_at: string | null }>(admin, 'prospects', 'id, display_name, deleted_at', 'id', ids);
  const live = new Map(named.filter(n => !n.deleted_at).map(n => [n.id, n.display_name || 'Unnamed']));
  return {
    partners,
    partnerLinks: ls.filter(l => live.has(l.prospect_id) && live.has(l.partner_prospect_id)).map(l => ({
      id: l.id, client: l.prospect_id, clientName: live.get(l.prospect_id)!, partner: l.partner_prospect_id,
      partnerName: live.get(l.partner_prospect_id)!, role: l.role,
    })),
  };
}
