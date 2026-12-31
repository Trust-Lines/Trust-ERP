import { buildHub, type ContactIn, type HubData, type OppIn, type PotIn, type ProjectIn, type ProspectIn } from './clientsHub';

// Reads everything the Clients & Leads page shows, in a fixed number of queries (no N+1):
// every live opportunity + potential, then the prospects / projects / contacts they point at.
// Bounded: ~600 opportunities and ~250 potentials today; LIMIT keeps a runaway table in check.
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

export type HubPayload = HubData & { owners: Record<string, string>; canSeeValues: boolean };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadClientsHub(admin: any, opts: { canSeeValues: boolean }): Promise<HubPayload> {
  const [oppRes, potRes] = await Promise.all([
    admin.from('opportunities')
      .select('id, prospect_id, title, brand, stage, estimated_value, currency, region, state, sales_owner_id, project_id, expected_close_date, won_at, closed_at, created_at, updated_at, external_project_code')
      .is('deleted_at', null).limit(LIMIT),
    admin.from('prospect_potentials')
      .select('id, prospect_id, title, brand, status, external_stage_label, region, state, assigned_to, last_contact_at, created_at, updated_at, external_project_code')
      .is('deleted_at', null).limit(LIMIT),
  ]);
  if (oppRes.error) throw new Error(`opportunities: ${oppRes.error.message}`);
  if (potRes.error) throw new Error(`potentials: ${potRes.error.message}`);
  const opps = (oppRes.data ?? []) as OppIn[];
  const pots = (potRes.data ?? []) as PotIn[];

  const prospectIds = [...new Set([...opps, ...pots].map(d => d.prospect_id).filter(Boolean) as string[])];
  const projectIds = [...new Set(opps.map(o => o.project_id).filter(Boolean) as string[])];

  const [prospectsRaw, projects, contacts] = await Promise.all([
    inChunks<ProspectIn & { deleted_at: string | null }>(admin, 'prospects',
      'id, display_name, person_name, organization_name, brand_name, main_email, main_phone, region, owner_id, deleted_at', 'id', prospectIds),
    inChunks<ProjectIn>(admin, 'projects', 'id, code, name, current_stage, closed_deal_date', 'id', projectIds),
    inChunks<ContactIn>(admin, 'prospect_contacts', 'id, prospect_id, name, title, email, phone, is_primary', 'prospect_id', prospectIds),
  ]);
  const prospects = prospectsRaw.filter(p => !p.deleted_at);

  const hub = buildHub({ prospects, opps, pots, projects, contacts });
  // Deal values leave the server only for people with the switch on (view.sales_deal_values).
  if (!opts.canSeeValues) for (const d of hub.deals) { d.value = null; d.currency = null; }

  const ownerIds = [...new Set([...hub.deals.map(d => d.ownerId), ...hub.customers.map(c => c.ownerId)].filter(Boolean) as string[])];
  const people = await inChunks<{ id: string; full_name: string | null }>(admin, 'profiles', 'id, full_name', 'id', ownerIds);
  const owners = Object.fromEntries(people.map(p => [p.id, p.full_name || 'Unnamed']));

  return { ...hub, owners, canSeeValues: opts.canSeeValues };
}
