// Custom board types (Trust System §6 / §11.4). T-ERP keeps a custom type's short code on its rows
// (production_items.custom_type_code). A type is one name system-wide: adding a name that already
// exists (any case) reuses that type and its code, so no spelling twin is made; a new name needs a
// short code (1–10 letters / digits) that no other type uses. PF codes are built with that code.
import { cleanTypeCode, standardType } from './cases';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface KnownType { name: string; code: string }

/** Every custom type already used on the board: name → its short code (first seen wins). */
export async function knownCustomTypes(admin: any): Promise<KnownType[]> {
  const { data } = await admin.from('production_items').select('type, custom_type_code')
    .not('custom_type_code', 'is', null).limit(10000) as { data: { type: string; custom_type_code: string }[] | null };
  const byName = new Map<string, KnownType>();
  for (const r of data ?? []) {
    const k = r.type.trim().toLowerCase();
    if (k && !byName.has(k) && !standardType(r.type)) byName.set(k, { name: r.type.trim(), code: r.custom_type_code });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export type TypeRequest = { type?: string; customTypeCode?: string | null };
export type ResolvedType = { type: string; code: string | null };

/** Standard types by their canonical name; custom ones reuse a known name or take a new, free code. */
export function resolveTypes(requests: TypeRequest[], known: KnownType[]): { types: ResolvedType[] } | { error: string; status: number } {
  const out: ResolvedType[] = [];
  for (const r of requests) {
    const name = String(r.type ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name) continue;
    const std = standardType(name);
    if (std) { out.push({ type: std, code: null }); continue; }
    if (!/[A-Za-z0-9]/.test(name)) return { error: 'Name needs at least one letter or digit', status: 400 };
    const same = known.find(k => k.name.toLowerCase() === name.toLowerCase());
    if (same) { out.push({ type: same.name, code: same.code }); continue; }
    const code = cleanTypeCode(r.customTypeCode);
    if (!code) return { error: `Enter a PF short code (1–10 letters or digits) for ${name}`, status: 400 };
    const taken = known.find(k => k.code === code) ?? out.find(o => o.code === code && o.type.toLowerCase() !== name.toLowerCase());
    if (taken) return { error: `The short code ${code} is already used by ${'name' in taken ? taken.name : taken.type}`, status: 409 };
    out.push({ type: name, code });
  }
  // One row per type even if it was asked twice.
  const seen = new Set<string>();
  return { types: out.filter(t => { const k = t.type.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }) };
}
