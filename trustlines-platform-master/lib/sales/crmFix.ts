// CRM data fixer (migration 201): merge duplicate clients, give a brand one official spelling
// everywhere, undo either. The row moves run inside SQL functions so each fix is all-or-nothing;
// this file only finds the rows and calls them. Callers check edit.crm_fix first.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { brandResolver, partnerRole, type BrandIn } from './clientsHub';

export class FixError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const BRAND_TABLES = [
  ['opportunities', 'brand'], ['prospect_potentials', 'brand'], ['prospects', 'brand_name'],
  ['lead_intake', 'brand'], ['design_projects', 'brand'],
] as const;
const LIMIT = 20000;

function rpcError(error: { message?: string; code?: string } | null): FixError | null {
  if (!error) return null;
  if (error.code === 'PGRST202' || /could not find the function|does not exist/i.test(error.message ?? '')) {
    return new FixError('A migration is not applied yet (201 / 202 / 203) — run it in Supabase first.', 503);
  }
  return new FixError(error.message ?? 'The fix failed', 400);
}

/** Every row (in every table holding a brand) that belongs to one of `keys`, and the spellings seen. */
export async function brandRowsFor(admin: any, keys: string[]) {
  const { data: brands, error } = await admin.from('brands').select('id, name, aliases').is('deleted_at', null).limit(LIMIT);
  if (error) throw rpcError(error) ?? new FixError(error.message);
  const resolve = brandResolver((brands ?? []) as BrandIn[]);
  const want = new Set(keys);
  const rows: Record<string, string[]> = {};
  const spellings = new Set<string>();
  for (const b of (brands ?? []) as BrandIn[]) if (want.has(`id:${b.id}`)) [b.name, ...b.aliases].forEach(s => spellings.add(s));

  for (const [table, col] of BRAND_TABLES) {
    const { data, error: e } = await admin.from(table).select(`id, ${col}, brand_id`)
      .or(`${col}.not.is.null,brand_id.not.is.null`).limit(LIMIT);
    if (e) throw new FixError(`${table}: ${e.message}`, 500);
    for (const r of (data ?? []) as Record<string, string | null>[]) {
      const k = resolve.key(r[col], r.brand_id);
      if (k && want.has(k)) {
        (rows[table] ??= []).push(r.id as string);
        if (r[col]?.trim()) spellings.add(r[col]!.trim());
      }
    }
  }
  const count = Object.values(rows).reduce((s, l) => s + l.length, 0);
  return { rows, spellings: [...spellings], count };
}

export async function setBrand(admin: any, actorId: string, p: { keys: string[]; name: string }) {
  const name = p.name.trim().replace(/\s+/g, ' ');
  if (!name) throw new FixError('Write the brand name');
  if (!p.keys.length) throw new FixError('Pick at least one brand');
  const officials = p.keys.filter(k => k.startsWith('id:')).map(k => k.slice(3));
  const official = officials[0] ?? null;
  const { rows, spellings, count } = await brandRowsFor(admin, p.keys);
  const aliases = spellings.filter(s => s.toLowerCase() !== name.toLowerCase());
  const { data, error } = await admin.rpc('crm_set_brand', {
    p_brand_id: official, p_name: name, p_aliases: aliases, p_rows: rows, p_retire: officials.slice(1), p_actor: actorId,
  });
  const err = rpcError(error);
  if (err) throw err;
  return { ...(data as { merge_id: string; brand_id: string }), count, spellings: aliases };
}

export type NewContact = { name: string; email: string | null; phone: string | null; primary?: boolean };

export async function mergeClients(admin: any, actorId: string,
  p: { into: string; from: string[]; name: string; contacts: NewContact[]; primary: string[] | null }) {
  // Migration 203: people ticked become contacts; `primary` = the contacts that are primary afterwards (several allowed).
  const { data: recs, error: re } = await admin.from('prospects').select('id, display_name, business_types').in('id', [p.into, ...p.from]);
  if (re) throw new FixError(re.message, 500);
  const partner = (recs ?? []).find((r: any) => partnerRole(r.business_types));
  if (partner) throw new FixError(`${partner.display_name ?? 'A record'} is an architect / contractor — link it to the client instead of merging`);
  const { data, error } = await admin.rpc('crm_merge_prospects', {
    p_into: p.into, p_from: p.from, p_name: p.name.trim() || null, p_brand_id: null, p_contacts: p.contacts,
    p_primary: p.primary, p_actor: actorId,
  });
  const err = rpcError(error);
  if (err) throw err;
  return { merge_id: data as string };
}

/** Link an architect / contractor to a client (or remove the link). */
export async function linkPartner(admin: any, actorId: string, p: { client: string; partner: string; role: 'architect' | 'contractor' | 'other' }) {
  if (p.client === p.partner) throw new FixError('A record cannot be its own partner');
  const { data: recs, error: re } = await admin.from('prospects').select('id, business_types, deleted_at').in('id', [p.client, p.partner]);
  if (re) throw new FixError(re.message, 500);
  const c = (recs ?? []).find((r: any) => r.id === p.client), q = (recs ?? []).find((r: any) => r.id === p.partner);
  if (!c || !q || c.deleted_at || q.deleted_at) throw new FixError('Record not found', 404);
  const { data: dup } = await admin.from('prospect_partner_links').select('id').eq('prospect_id', p.client)
    .eq('partner_prospect_id', p.partner).is('deleted_at', null).limit(1);
  if (dup?.length) return { id: dup[0].id as string, existed: true };
  const { data, error } = await admin.from('prospect_partner_links')
    .insert({ prospect_id: p.client, partner_prospect_id: p.partner, role: p.role, created_by: actorId }).select('id').single();
  if (error) throw rpcError(error.code === '42P01' ? { code: 'PGRST202', message: 'does not exist' } : error)!;
  return { id: data.id as string, existed: false };
}

export async function unlinkPartner(admin: any, linkId: string) {
  const { data, error } = await admin.from('prospect_partner_links').update({ deleted_at: new Date().toISOString() })
    .eq('id', linkId).is('deleted_at', null).select('prospect_id, partner_prospect_id');
  if (error) throw new FixError(error.message, 500);
  if (!data?.length) throw new FixError('Link not found', 404);
  return data[0] as { prospect_id: string; partner_prospect_id: string };
}

export async function undoFix(admin: any, actorId: string, mergeId: string) {
  const { error } = await admin.rpc('crm_undo_merge', { p_merge: mergeId, p_actor: actorId });
  const err = rpcError(error);
  if (err) throw err;
}
