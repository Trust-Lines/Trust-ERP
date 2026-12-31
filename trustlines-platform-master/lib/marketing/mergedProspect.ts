/* eslint-disable @typescript-eslint/no-explicit-any */
// A prospect merged into another one by the CRM data fixer (migration 201) is soft-deleted but must never be
// purged, restored from the trash or get new deals: they belong to the record it was merged into.
// Before migration 201 the column doesn't exist — then nothing is merged and these are no-ops.

/** The record a prospect was merged into, or null (also when migration 201 isn't applied yet). */
export async function mergedInto(admin: any, prospectId: string): Promise<string | null> {
  const { data, error } = await admin.from('prospects').select('merged_into_id').eq('id', prospectId).maybeSingle();
  if (error) return null;
  return (data as { merged_into_id: string | null } | null)?.merged_into_id ?? null;
}

/** Follow merges to the record that is kept (a few hops at most). */
export async function keptProspectId(admin: any, prospectId: string): Promise<string> {
  let id = prospectId;
  for (let i = 0; i < 5; i++) {
    const next = await mergedInto(admin, id);
    if (!next) return id;
    id = next;
  }
  return id;
}

/** Ids of merged prospects among `ids` (empty before migration 201). */
export async function mergedIds(admin: any, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data, error } = await admin.from('prospects').select('id').in('id', ids).not('merged_into_id', 'is', null);
  if (error) return new Set();
  return new Set(((data ?? []) as { id: string }[]).map(r => r.id));
}
