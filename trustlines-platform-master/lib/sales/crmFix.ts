// CRM data fixer (migration 201): merge duplicate clients, give a brand one official spelling
// everywhere, undo either. The row moves run inside SQL functions so each fix is all-or-nothing;
// this file only finds the rows and calls them. Callers check edit.crm_fix first.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { brandResolver, type BrandIn } from './clientsHub';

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
    return new FixError('A migration is not applied yet (201 / 202) — run it in Supabase first.', 503);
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

export type NewContact = { name: string; email: string | null; phone: string | null };

export async function mergeClients(admin: any, actorId: string, p: { into: string; from: string[]; name: string; contacts: NewContact[] }) {
  // Migration 202: the people ticked in the merge window are added to the kept record as contacts.
  const { data, error } = await admin.rpc('crm_merge_prospects', {
    p_into: p.into, p_from: p.from, p_name: p.name.trim() || null, p_brand_id: null, p_contacts: p.contacts, p_actor: actorId,
  });
  const err = rpcError(error);
  if (err) throw err;
  return { merge_id: data as string };
}

export async function undoFix(admin: any, actorId: string, mergeId: string) {
  const { error } = await admin.rpc('crm_undo_merge', { p_merge: mergeId, p_actor: actorId });
  const err = rpcError(error);
  if (err) throw err;
}
