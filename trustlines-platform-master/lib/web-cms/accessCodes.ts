// Access codes that reveal private website projects (migration 193). The database keeps only a
// bcrypt hash: a code is never read back, logged or audited, only created or replaced through the
// web_set_access_code RPC.

import { parseRegion, type WebRegion } from './regions';

export interface AccessCodeRow {
  id: string;
  label: string;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
  /** Every linked project, including ones that are public now (a link only matters while the project is private). */
  project_ids: string[];
}

export const MIN_CODE_LENGTH = 8;
const MAX_CODE_BYTES = 72; // bcrypt ignores everything after this
const GENERATED_LENGTH = 12;
const MAX_LABEL_LENGTH = 80;
// No 0/O/o, 1/l/I/i: they get mixed up when a code is read out or copied by hand.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Never includes code_hash. */
const CODE_COLUMNS = 'id, label, is_active, expires_at, created_at, web_project_access(project_id)';

type Failure = { error: string };
type RawCode = Omit<AccessCodeRow, 'project_ids'> & { web_project_access: { project_id: string }[] | null };

const toRow = ({ web_project_access, ...code }: RawCode): AccessCodeRow => ({
  ...code, project_ids: (web_project_access ?? []).map(l => l.project_id),
});

export function generateAccessCode(): string {
  const limit = 256 - (256 % CODE_ALPHABET.length); // drop the uneven tail so every character is equally likely
  let out = '';
  while (out.length < GENERATED_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(GENERATED_LENGTH * 2))) {
      if (byte < limit && out.length < GENERATED_LENGTH) out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
    }
  }
  return out;
}

export function parseAccessCode(raw: unknown): Failure | { code: string } {
  const code = typeof raw === 'string' ? raw.trim() : '';
  if (code.length < MIN_CODE_LENGTH) return { error: `The code must be at least ${MIN_CODE_LENGTH} characters` };
  if (new TextEncoder().encode(code).length > MAX_CODE_BYTES) return { error: 'The code is too long' };
  return { code };
}

export function parseLabel(raw: unknown): Failure | { label: string } {
  const label = typeof raw === 'string' ? raw.trim().slice(0, MAX_LABEL_LENGTH) : '';
  return label ? { label } : { error: 'Give the code a label' };
}

export function parseIds(raw: unknown): Failure | { ids: string[] } {
  if (!Array.isArray(raw) || raw.length > 500 || !raw.every(x => typeof x === 'string' && UUID_RE.test(x))) {
    return { error: 'Invalid selection' };
  }
  return { ids: [...new Set(raw as string[])] };
}

export interface PrivacyInput {
  isPrivate: boolean;
  codeIds: string[];
  /** Left out when not sent (e.g. migration 194 is not applied). */
  region?: WebRegion | null;
}

/** The project form's optional privacy block. Omitted = leave is_private and the links untouched. */
export function parsePrivacy(raw: unknown): Failure | { privacy: PrivacyInput | undefined } {
  if (raw === undefined) return { privacy: undefined };
  const p = (raw ?? {}) as { isPrivate?: unknown; codeIds?: unknown; region?: unknown };
  if (typeof p.isPrivate !== 'boolean') return { error: 'isPrivate must be true or false' };
  const parsed = parseIds(p.codeIds);
  if ('error' in parsed) return parsed;
  const rg = parseRegion(p.region);
  if ('error' in rg) return rg;
  return { privacy: { isPrivate: p.isPrivate, codeIds: parsed.ids, ...(rg.region !== undefined ? { region: rg.region } : {}) } };
}

/** Project columns for a privacy block. A public project never keeps a region: only code holders may see it. */
export function privacyColumns(p: PrivacyInput | undefined, hasRegionColumn = false): Record<string, unknown> {
  if (!p) return {};
  if (!p.isPrivate) return { is_private: false, ...(hasRegionColumn || p.region !== undefined ? { region: null } : {}) };
  return { is_private: true, ...(p.region !== undefined ? { region: p.region } : {}) };
}

/** For the audit log. */
export function privacyAudit(p: PrivacyInput | undefined): Record<string, unknown> {
  if (!p) return {};
  return { is_private: p.isPrivate, access_code_ids: p.codeIds, ...(p.isPrivate && p.region !== undefined ? { region: p.region } : {}) };
}

export type CodeStatus = 'active' | 'off' | 'expired';

export function codeStatus(c: Pick<AccessCodeRow, 'is_active' | 'expires_at'>, now = Date.now()): CodeStatus {
  if (!c.is_active) return 'off';
  return c.expires_at && Date.parse(c.expires_at) <= now ? 'expired' : 'active';
}

/** Maps an RPC failure to a safe answer; the database's own message is not passed on. */
export function setCodeFailure(dbCode: string | undefined): { error: string; status: number } {
  if (dbCode === '22023') return { error: `The code must be at least ${MIN_CODE_LENGTH} characters`, status: 400 };
  if (dbCode === 'P0002') return { error: 'Access code not found', status: 404 };
  return { error: 'Could not save the access code', status: 500 };
}

/** All codes, newest first; null when they cannot be read (e.g. migration 193 is not applied). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadAccessCodes(admin: any): Promise<AccessCodeRow[] | null> {
  const { data, error } = await admin.from('web_access_codes').select(CODE_COLUMNS)
    .order('created_at', { ascending: false }).limit(500);
  return error ? null : (data as RawCode[]).map(toRow);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadAccessCode(admin: any, id: string): Promise<AccessCodeRow | null> {
  const { data } = await admin.from('web_access_codes').select(CODE_COLUMNS).eq('id', id).maybeSingle();
  return data ? toRow(data as RawCode) : null;
}

/** Returns an error message when one of the codes does not exist. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function checkAccessCodes(admin: any, ids: string[]): Promise<string | null> {
  if (!ids.length) return null;
  const { data, error } = await admin.from('web_access_codes').select('id').in('id', ids);
  if (error) return error.message;
  return data.length === ids.length ? null : 'An access code no longer exists. Reload the page.';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function applyLinks(admin: any, key: LinkKey, id: string, current: string[], next: string[]): Promise<string | null> {
  const other = key === 'code_id' ? 'project_id' : 'code_id';
  // Removals first: if a step fails, a project is hidden from someone rather than shown to them.
  const gone = current.filter(x => !next.includes(x));
  if (gone.length) {
    const { error } = await admin.from('web_project_access').delete().eq(key, id).in(other, gone);
    if (error) return error.message;
  }
  const added = next.filter(x => !current.includes(x));
  if (added.length) {
    const { error } = await admin.from('web_project_access')
      .upsert(added.map(x => ({ [key]: id, [other]: x })), { onConflict: 'code_id,project_id', ignoreDuplicates: true });
    if (error) return error.message;
  }
  return null;
}
type LinkKey = 'code_id' | 'project_id';

/** Makes `codeIds` the full set of codes that open this project. Returns an error message or null. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function setProjectCodes(admin: any, projectId: string, codeIds: string[]): Promise<string | null> {
  const { data, error } = await admin.from('web_project_access').select('code_id').eq('project_id', projectId);
  if (error) return error.message;
  return applyLinks(admin, 'project_id', projectId, data.map((l: { code_id: string }) => l.code_id), codeIds);
}

/**
 * Makes `projectIds` the full set of PRIVATE projects this code opens. Links to projects that are
 * public at the moment are not listed in the picker, so they are left as they are.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function setCodeProjects(admin: any, codeId: string, projectIds: string[]): Promise<string | null> {
  const [links, privates] = await Promise.all([
    admin.from('web_project_access').select('project_id').eq('code_id', codeId),
    admin.from('web_projects').select('id').eq('is_private', true),
  ]);
  const error = links.error ?? privates.error;
  if (error) return error.message;
  const privateIds = new Set<string>(privates.data.map((p: { id: string }) => p.id));
  if (projectIds.some(x => !privateIds.has(x))) return 'Only private projects can be selected. Reload the page.';
  const current = links.data.map((l: { project_id: string }) => l.project_id).filter((x: string) => privateIds.has(x));
  return applyLinks(admin, 'code_id', codeId, current, projectIds);
}
