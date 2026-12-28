import { addressFromName, brandFromDropboxPath } from '@/lib/projects/listInfo';
import { DESIGN_FALLBACK_ROOTS, DESIGN_MAIN_ROOTS } from '@/lib/dropbox/folderScan';
import { mergeDesignRows, type DesignRecord, type DesignRow, type SystemProject } from '@/lib/design/designProjects';
import { designFolderFromPath, parseDesignFolder, type DesignFolder } from '@/lib/design/serverFolders';
import { DESIGN_PROJECT_COLS, DESIGN_PROJECTS_NOT_READY, tableMissing } from '@/lib/design/projectsApi';

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * The Design server's project folders, from the Dropbox folder index (Dropbox Matching's scan of
 * the team Dropbox — the mirror of \\Trust-Supply\Design\TLines).
 */
export async function loadDesignFolders(admin: any): Promise<{ folders: DesignFolder[]; scannedAt: string | null }> {
  const folders: DesignFolder[] = [];
  let scannedAt: string | null = null;
  for (const root of DESIGN_MAIN_ROOTS) {
    for (let from = 0; from < 50_000; from += 1000) {
      const { data, error } = await admin.from('dropbox_folder_index')
        .select('path_display, scanned_at').ilike('path_lower', `${root.toLowerCase()}/%`)
        .order('path_lower').range(from, from + 999);
      if (error) { console.error('[design] folder index:', error.message); break; }
      const page = (data ?? []) as { path_display: string; scanned_at: string | null }[];
      for (const r of page) {
        const f = parseDesignFolder(r.path_display, root);
        if (f) folders.push(f);
        if (r.scanned_at && (!scannedAt || r.scanned_at > scannedAt)) scannedAt = r.scanned_at;
      }
      if (page.length < 1000) break;
    }
  }
  return { folders, scannedAt };
}

/** Design records with the Folder matching columns (migration 190); without them until it runs. */
async function loadDesignRecords(admin: any) {
  const q = (cols: string) => admin.from('design_projects').select(cols).is('deleted_at', null).limit(5000);
  const full = await q(`${DESIGN_PROJECT_COLS}, dropbox_folder_path, no_folder, archived_at`);
  if (!full.error || !/archived_at/.test(full.error.message ?? '')) {
    if (!full.error || !/dropbox_folder_path|no_folder/.test(full.error.message ?? '')) return full;
    return q(DESIGN_PROJECT_COLS);
  }
  const mid = await q(`${DESIGN_PROJECT_COLS}, dropbox_folder_path, no_folder`);
  return mid.error && /dropbox_folder_path|no_folder/.test(mid.error.message ?? '') ? q(DESIGN_PROJECT_COLS) : mid;
}

/** Every row of Design → Projects: system projects, design records and Design-server folders. */
export async function loadDesignRows(admin: any): Promise<{ rows: DesignRow[]; notReady: string | null; scannedAt: string | null }> {
  const [projectsRes, designsRes, { folders, scannedAt }] = await Promise.all([
    admin.from('projects')
      .select('id, code, name, region, site_location, customer_id, dropbox_root_path, categories, created_at')
      .neq('is_archived', true).is('deleted_at', null),
    loadDesignRecords(admin),
    loadDesignFolders(admin),
  ]);

  type ProjectRow = {
    id: string; code: string; name: string; region: string | null; site_location: string | null;
    customer_id: string | null; dropbox_root_path: string | null; categories: string[] | null; created_at: string | null;
  };
  const projectRows = (projectsRes.data ?? []) as ProjectRow[];
  const customerIds = [...new Set(projectRows.map(p => p.customer_id).filter(Boolean))] as string[];
  const { data: customers } = customerIds.length
    ? await admin.from('customers').select('id, name').in('id', customerIds)
    : { data: [] };
  const customerName = new Map(((customers ?? []) as { id: string; name: string }[]).map(c => [c.id, c.name]));

  const projects: SystemProject[] = projectRows.map(p => ({
    id: p.id, code: p.code, name: p.name, region: p.region,
    brand: (p.customer_id && customerName.get(p.customer_id)) || brandFromDropboxPath(p.dropbox_root_path),
    address: p.site_location || addressFromName(p.name, p.code),
    categories: p.categories ?? [], created_at: p.created_at,
  }));

  const notReady = designsRes.error && tableMissing(designsRes.error) ? DESIGN_PROJECTS_NOT_READY : null;
  if (designsRes.error && !notReady) console.error('[design] design_projects:', designsRes.error.message);
  const designs = (designsRes.error ? [] : designsRes.data ?? []) as DesignRecord[];
  return { rows: mergeDesignRows(projects, designs, folders, path => designFolderFromPath(path, DESIGN_MAIN_ROOTS)), notReady, scannedAt };
}

/** One row by its URL key (/design/<key>), or null. */
export async function loadDesignRow(admin: any, key: string): Promise<DesignRow | null> {
  const { rows } = await loadDesignRows(admin);
  return rows.find(r => r.key === key) ?? null;
}

// The files API resolves a key to its folder on every call; the whole list is read at most once a
// minute per server instance.
let cached: { at: number; rows: DesignRow[] } | null = null;

/** The Design-server folder of /design/<key>, or null. */
export async function designFolderForKey(admin: any, key: string): Promise<{ row: DesignRow | null; root: string | null }> {
  if (!cached || Date.now() - cached.at > 60_000) cached = { at: Date.now(), rows: (await loadDesignRows(admin)).rows };
  const row = cached.rows.find(r => r.key === key) ?? null;
  return { row, root: row?.folderPath?.replace(/\/+$/, '') ?? null };
}

/** Every scanned folder path under the Design roots — the filing system and the old layout. */
export async function loadDesignIndexPaths(admin: any): Promise<string[]> {
  const out: string[] = [];
  for (const root of [...DESIGN_MAIN_ROOTS, ...DESIGN_FALLBACK_ROOTS]) {
    for (let from = 0; from < 50_000; from += 1000) {
      const { data, error } = await admin.from('dropbox_folder_index').select('path_display')
        .ilike('path_lower', `${root.toLowerCase()}/%`).order('path_lower').range(from, from + 999);
      if (error) break;
      const page = (data ?? []) as { path_display: string }[];
      out.push(...page.map(r => r.path_display));
      if (page.length < 1000) break;
    }
  }
  return out;
}

/** Is this path inside the Design server (filing system or old layout)? */
export function insideDesignRoots(path: string): boolean {
  const p = path.toLowerCase().replace(/\/+$/, '');
  if (p.split('/').some(s => s === '..' || s === '.')) return false;
  return [...DESIGN_MAIN_ROOTS, ...DESIGN_FALLBACK_ROOTS].some(r => p.startsWith(r.toLowerCase().replace(/\/+$/, '') + '/'));
}
