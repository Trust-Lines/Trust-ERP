// Projects → New project (short form) and the project page's "Send to Trust".
//
// Anyone the Roles page lets open projects (edit.project_open — T-Lines PMs, the Sales manager,
// GM, ops) opens a won job here without going through the Sales pipeline: the next free number,
// the project row, its Dropbox folders. It is NOT sent to the Trust System yet — that is a second,
// deliberate step (edit.project_to_trust) once everything the Trust Lines team needs is on it.
//
// The customer's name isn't a project column: like the Sales Close Won flow it names the Dropbox
// client folder (".../Clients/<Customer>/<code - address>"), and is read back from there.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { logAudit } from '@/lib/audit/log';
import {
  REGION_CODES, SERVICE_LINE_VALUES, composeProjectCode, dropboxRegionFolder, dropboxSectionForServiceLine,
} from '@/lib/regions';
import { buildDropboxProjectPath } from '@/lib/dropbox/paths';
import { createProjectFolders } from '@/lib/dropbox/upload';
import { reserveFreeProjectNumber } from '@/lib/projects/number';
import { createTrustProject } from '@/lib/trust/createProject';
import { brandFromDropboxPath } from '@/lib/projects/listInfo';

import { QUICK_TYPES } from './quickOpenShared';
export { PROJECT_OPEN_KEY, PROJECT_TO_TRUST_KEY, QUICK_TYPES } from './quickOpenShared';

export interface QuickProjectInput {
  region: string;
  serviceLine: string;
  customerName: string;
  city: string;
  street: string;
  state: string;
  categories: string[];
  /** Sale value per type (what the customer pays — never a vendor price). */
  categoryValues: Record<string, number>;
  estDeliveryDate: string;
  tlinesPmId: string;
  trustlinesPmId: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Reads and checks the form. Returns the clean input, or the list of what is missing / wrong. */
export function parseQuickProject(body: unknown): { ok: true; input: QuickProjectInput } | { ok: false; errors: string[] } {
  const b = (body ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const region = str(b.region, 40);
  const serviceLine = str(b.serviceLine, 40);
  const customerName = str(b.customerName, 120).replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  const city = str(b.city, 80);
  const street = str(b.street, 160);
  const state = str(b.state, 40);
  const estDeliveryDate = str(b.estDeliveryDate, 10);
  const tlinesPmId = str(b.tlinesPmId, 36);
  const trustlinesPmId = str(b.trustlinesPmId, 36);
  const categories = [...new Set((Array.isArray(b.categories) ? b.categories : []).map(c => str(c, 40)).filter(c => QUICK_TYPES.includes(c)))];
  const rawValues = (b.categoryValues && typeof b.categoryValues === 'object' ? b.categoryValues : {}) as Record<string, unknown>;
  const categoryValues: Record<string, number> = {};
  for (const c of categories) {
    const n = Number(rawValues[c]);
    if (Number.isFinite(n) && n > 0 && n < 1e9) categoryValues[c] = Math.round(n * 100) / 100;
  }

  if (!REGION_CODES.includes(region)) errors.push('Region');
  if (!SERVICE_LINE_VALUES.includes(serviceLine)) errors.push('Service line');
  if (!customerName) errors.push('Customer name');
  if (!city) errors.push('City');
  if (!state) errors.push('State');
  if (!categories.length) errors.push('At least one type');
  const noValue = categories.filter(c => !(c in categoryValues));
  if (noValue.length) errors.push(`Amount for ${noValue.join(', ')}`);
  if (!DATE_RE.test(estDeliveryDate) || Number.isNaN(Date.parse(estDeliveryDate))) errors.push('Estimated delivery date');
  if (!UUID_RE.test(tlinesPmId)) errors.push('T-Lines PM');
  if (!UUID_RE.test(trustlinesPmId)) errors.push('Trust Lines PM');

  if (errors.length) return { ok: false, errors };
  return { ok: true, input: { region, serviceLine, customerName, city, street, state, categories, categoryValues, estDeliveryDate, tlinesPmId, trustlinesPmId } };
}

const composeAddress = (city: string, street: string, state: string) =>
  [city, street, state].map(s => s.trim()).filter(Boolean).join(' - ');

/** The picked PMs must be active people in the right role. */
async function checkPeople(admin: any, input: QuickProjectInput): Promise<string[]> {
  const { data } = await admin.from('profiles').select('id, role, is_active').in('id', [input.tlinesPmId, input.trustlinesPmId]);
  const byId = new Map(((data ?? []) as { id: string; role: string; is_active: boolean | null }[]).map(p => [p.id, p]));
  const errors: string[] = [];
  const t = byId.get(input.tlinesPmId);
  if (!t || t.role !== 'tlines_pm' || t.is_active === false) errors.push('T-Lines PM (not an active T-Lines PM)');
  const tr = byId.get(input.trustlinesPmId);
  if (!tr || tr.role !== 'trustlines_pm' || tr.is_active === false) errors.push('Trust Lines PM (not an active Trust Lines PM)');
  return errors;
}

export class QuickOpenError extends Error {
  status: number;
  errors: string[];
  constructor(message: string, status = 400, errors: string[] = []) { super(message); this.status = status; this.errors = errors; }
}

/** Opens the project: number, row, Dropbox folders. Not sent to the Trust System. */
export async function openQuickProject(admin: any, input: QuickProjectInput, actorId: string): Promise<{ id: string; code: string; dropbox: string }> {
  const people = await checkPeople(admin, input);
  if (people.length) throw new QuickOpenError('Check the form', 400, people);

  let number: number;
  try { number = await reserveFreeProjectNumber(admin); }
  catch (e) { throw new QuickOpenError(e instanceof Error ? e.message : 'Could not reserve a project number', 503); }

  const code = composeProjectCode(input.serviceLine, input.region, number);
  const addr = composeAddress(input.city, input.street, input.state);
  const dropboxParams = {
    dropboxSection: dropboxSectionForServiceLine(input.serviceLine),
    dropboxRegion: dropboxRegionFolder(input.region),
    dropboxStatus: 'Under Working',
    dropboxClientType: 'Clients',
    dropboxClientName: input.customerName,
    projectNo: code,
    address: addr,
  };
  const { projectFolderPath } = buildDropboxProjectPath(dropboxParams);
  const dealValue = Object.values(input.categoryValues).reduce((s, n) => s + n, 0);
  const today = new Date().toISOString().slice(0, 10);

  const { data: project, error } = await admin.from('projects').insert({
    code, name: `${code} - ${addr}`,
    region: input.region, service_line: input.serviceLine, site_location: addr,
    categories: input.categories, category_values: input.categoryValues,
    deal_value: Math.round(dealValue * 100) / 100, currency: 'USD',
    closed_deal_date: today, est_delivery_date: input.estDeliveryDate,
    tlines_pm_id: input.tlinesPmId, trustlines_pm_id: input.trustlinesPmId,
    is_draft: false, current_stage: 'closed_deal', current_phase: 'finalization',
    dropbox_root_path: projectFolderPath, created_by: actorId,
    is_archived: false, hard_deadline: false,
  }).select('id, code').single();
  if (error || !project) {
    const dup = /duplicate key|unique constraint/i.test(error?.message ?? '');
    throw new QuickOpenError(dup ? `Project number ${code} is already taken — try again` : 'Could not open the project', dup ? 409 : 500);
  }

  let dropbox = 'created';
  try {
    const r = await createProjectFolders(dropboxParams as any, input.categories);
    if (r.alreadyExists) dropbox = 'existing folder kept';
  } catch (e) {
    dropbox = 'pending';
    console.error('[quick-open] dropbox folders pending:', e instanceof Error ? e.message : e);
  }

  await logAudit({
    actorId, action: 'project.created', projectId: project.id, resource: `project:${project.id}`,
    newValue: { code, via: 'quick_form', region: input.region, categories: input.categories, dropbox },
  });
  if (input.tlinesPmId !== actorId) {
    await admin.from('notifications').insert({
      user_id: input.tlinesPmId, project_id: project.id, type: 'project',
      title: 'New project for you', body: `${code} was opened and is yours to follow.`, link: `/projects/${project.id}`,
    });
  }
  return { id: project.id, code, dropbox };
}

// ── Send to Trust ───────────────────────────────────────────────────────────────────────────

export const TRUST_READY_COLS =
  'id, code, region, categories, category_values, site_location, dropbox_root_path, est_delivery_date, tlines_pm_id, trustlines_pm_id, delivered_to_trust_at, created_by';

export interface TrustReadyProject {
  id: string; code: string | null; region: string | null; categories: string[] | null;
  category_values: Record<string, number> | null; site_location: string | null; dropbox_root_path: string | null;
  est_delivery_date: string | null; tlines_pm_id: string | null; trustlines_pm_id: string | null;
  delivered_to_trust_at: string | null; created_by: string | null;
}

/** "STSE 512" → 512. The Trust System numbers projects with digits only. */
export function trustNumberOf(code: string | null | undefined): number | null {
  const m = String(code ?? '').trim().match(/^(?:[A-Z]{2,4}\s+)?(\d{1,6})$/i);
  return m ? Number(m[1]) : null;
}

/** What still has to be on the project before the Trust Lines team gets it. Empty = ready. */
export function trustMissing(p: TrustReadyProject): string[] {
  const missing: string[] = [];
  if (trustNumberOf(p.code) == null) missing.push('A plain project number (the Trust System takes digits only)');
  if (!p.region || !REGION_CODES.includes(p.region)) missing.push('Region');
  if (!brandFromDropboxPath(p.dropbox_root_path)) missing.push('Customer name');
  if (!p.site_location?.trim()) missing.push('Address');
  const cats = p.categories ?? [];
  if (!cats.length) missing.push('Types');
  const noValue = cats.filter(c => !((p.category_values ?? {})[c] > 0));
  if (noValue.length) missing.push(`Amount for ${noValue.join(', ')}`);
  if (!p.est_delivery_date) missing.push('Estimated delivery date');
  if (!p.tlines_pm_id) missing.push('T-Lines PM');
  if (!p.trustlines_pm_id) missing.push('Trust Lines PM');
  return missing;
}

export type SendResult = { ok: true; existed: boolean } | { ok: false; status: number; error: string; missing?: string[] };

/** Opens the project in the Trust System (once). Idempotent: already there → marked, not re-sent. */
export async function sendProjectToTrust(admin: any, projectId: string, actorId: string): Promise<SendResult> {
  const { data: p } = await admin.from('projects').select(TRUST_READY_COLS).eq('id', projectId).is('deleted_at', null).maybeSingle();
  if (!p) return { ok: false, status: 404, error: 'Project not found' };
  const project = p as TrustReadyProject;
  const missing = trustMissing(project);
  if (missing.length) return { ok: false, status: 409, error: 'Fill these in before sending', missing };

  const r = await createTrustProject({
    region: project.region!, projectNo: trustNumberOf(project.code)!,
    name: brandFromDropboxPath(project.dropbox_root_path)!, address: project.site_location!, types: project.categories ?? [],
  });
  if (!r.ok) return { ok: false, status: 502, error: r.error };

  if (!project.delivered_to_trust_at) {
    await admin.from('projects').update({ delivered_to_trust_at: new Date().toISOString() }).eq('id', projectId).is('delivered_to_trust_at', null);
  }
  await logAudit({
    actorId, action: r.existed ? 'project.trust_already_there' : 'project.opened_in_trust', projectId,
    resource: `project:${projectId}`, newValue: { projectNo: trustNumberOf(project.code), via: 'project_page' },
  });
  if (!r.existed && project.trustlines_pm_id && project.trustlines_pm_id !== actorId) {
    await admin.from('notifications').insert({
      user_id: project.trustlines_pm_id, project_id: projectId, type: 'project',
      title: 'New project in the Trust System', body: `${project.code} was sent to Trust Lines — it is yours to follow.`,
      link: `/projects/${projectId}`,
    });
  }
  return { ok: true, existed: r.existed };
}
