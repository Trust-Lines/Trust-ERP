// Settings → Project form: which fields Projects → New project (short form) and Send to Trust
// insist on. Stored in app_settings (migration 187) under 'project.required_fields'; an admin
// picks them. Nothing is required until someone does (and before 187 is run).
//
// Region and service line are never optional: the project number ("STSE 512") and its Dropbox
// folder are made from them. Browser-safe (loadRequiredFields takes the server's admin client).

/* eslint-disable @typescript-eslint/no-explicit-any */

export const PROJECT_REQUIRED_KEY = 'edit.project_required';
export const REQUIRED_SETTING = 'project.required_fields';

export const OPTIONAL_FIELDS = [
  { key: 'customerName', label: 'Customer name' },
  { key: 'city', label: 'City' },
  { key: 'street', label: 'Street' },
  { key: 'state', label: 'State' },
  { key: 'types', label: 'Types (at least one)' },
  { key: 'typeAmounts', label: 'An amount for every type' },
  { key: 'estDeliveryDate', label: 'Estimated delivery date' },
  { key: 'tlinesPm', label: 'T-Lines PM' },
  { key: 'trustlinesPm', label: 'Trust Lines PM' },
] as const;
export type RequiredField = typeof OPTIONAL_FIELDS[number]['key'];
const FIELD_KEYS = new Set<string>(OPTIONAL_FIELDS.map(f => f.key));

export function cleanRequired(v: unknown): RequiredField[] {
  const list = Array.isArray(v) ? v : [];
  return [...new Set(list.filter((k): k is RequiredField => typeof k === 'string' && FIELD_KEYS.has(k)))];
}

/** The required fields now. Never throws: a missing table or row means none. */
export async function loadRequiredFields(admin: any): Promise<RequiredField[]> {
  try {
    const { data, error } = await admin.from('app_settings').select('value').eq('key', REQUIRED_SETTING).maybeSingle();
    if (error || !data) return [];
    return cleanRequired((data as { value: unknown }).value);
  } catch {
    return [];
  }
}

export const APP_SETTINGS_NOT_READY = 'Run migration 187_app_settings.sql in Supabase first, then try again.';
