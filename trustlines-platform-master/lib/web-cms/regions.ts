// Region of a private website project (migration 194). Only visitors with an access code see it, so
// a public project never holds one (the database enforces this too).

export const WEB_REGIONS = [
  { value: 'NE', label: 'North East' },
  { value: 'SE', label: 'South East' },
  { value: 'NW', label: 'North West' },
  { value: 'WEST', label: 'West' },
] as const;

export type WebRegion = (typeof WEB_REGIONS)[number]['value'];

/** undefined = not sent (leave as is), null = no region. */
export function parseRegion(raw: unknown): { error: string } | { region: WebRegion | null | undefined } {
  if (raw === undefined) return { region: undefined };
  if (raw === null || raw === '') return { region: null };
  const hit = WEB_REGIONS.find(r => r.value === raw);
  return hit ? { region: hit.value } : { error: 'Unknown region' };
}
