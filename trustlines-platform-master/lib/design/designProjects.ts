// Design → Projects (/design): one design record per project number, the way the Design list in
// ClickUp worked. Every project in the system is a row; designs that started before the deal
// closed (a number, no project yet) are rows too. Browser-safe — no server imports.

import type { DesignFolder, FolderState } from '@/lib/design/serverFolders';

export const DESIGN_STAGES = ['new_incoming', 'ready_to_start', 'working_on_it', 'waiting_client', 'deal_closed', 'deal_missed'] as const;
export type DesignStage = (typeof DESIGN_STAGES)[number];

export const DESIGN_STAGE_LABEL: Record<DesignStage, string> = {
  new_incoming: 'New incoming',
  ready_to_start: 'Ready to start',
  working_on_it: 'Working on it',
  waiting_client: 'Sent · waiting client',
  deal_closed: 'Deal closed',
  deal_missed: 'Deal missed',
};

export const isDesignStage = (v: unknown): v is DesignStage =>
  typeof v === 'string' && (DESIGN_STAGES as readonly string[]).includes(v);

/** A project in the system with no design record yet: the deal is won, so its design is "Deal closed". */
export const STAGE_FOR_PROJECT_WITHOUT_DESIGN: DesignStage = 'deal_closed';

// The ClickUp Design list's drop-downs, kept as the choices here so the year-end import fits.
export const DESIGN_PROJECT_TYPES = ['New Construction', 'Small Remodel', 'Full Remodel', 'BID', 'ITEMS'];
export const DESIGN_STATUSES = ['Working on it', 'Waiting', 'HOLD', 'Layout sent', 'Design sent', 'Layout & EST Sent', 'Design Proposal Sent', 'Estimate Sent', 'SENT', 'Design Done', 'Done'];
export const DESIGN_TODOS = ['Nothing', 'Design', 'LayOut', 'Layout & Design', 'LayOut & Estimate', 'Design, Layout & Estimate', 'Estimate', 'Modify Request', 'Request more information', 'New identity', 'IMAGE'];
export const DESIGN_REGIONS = ['TLINES_NE', 'TLINES_SE', 'TLINES_NW', 'CVW'];

/** "STNW 529", "stnw-529", "STNW529" → "STNW529": how a ClickUp number meets a system project code. */
export function normalizeProjectNo(no: string | null | undefined): string {
  return (no ?? '').toUpperCase().replace(/[\s\-_.]/g, '');
}

/** The region a number's prefix names: ST/DS/PS + NE|SE|NW, or ST W → CVW. */
export function regionFromProjectNo(no: string | null | undefined): string | null {
  const m = normalizeProjectNo(no).match(/^[A-Z]{2}(NE|SE|NW|W)/);
  if (!m) return null;
  return m[1] === 'W' ? 'CVW' : `TLINES_${m[1]}`;
}

/** Numeric-aware order of project numbers: STNE 99 < STNE 417 < STNW 529. */
export function compareProjectNo(a: string, b: string): number {
  const num = (s: string) => Number(s.match(/\d+/)?.[0] ?? NaN);
  const na = num(a), nb = num(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
  return a.localeCompare(b, undefined, { numeric: true });
}

export interface DesignRecord {
  id: string;
  project_no: string;
  project_id: string | null;
  name: string | null;
  brand: string | null;
  region: string | null;
  project_type: string | null;
  store_type: string | null;
  stage: DesignStage;
  stage_changed_at: string | null;
  designer_ids: string[];
  design_status: string | null;
  todo: string | null;
  contact: string | null;
  notes: string | null;
  created_at: string | null;
  /** Folder matching (migration 190): the Design-server folder picked by hand, or none. */
  dropbox_folder_path?: string | null;
  no_folder?: boolean;
  /** Folder matching → Archive (migration 192). */
  archived_at?: string | null;
}

export interface SystemProject {
  id: string;
  code: string;
  name: string;
  region: string | null;
  brand: string | null;
  address: string | null;
  categories: string[];
  created_at: string | null;
}

/** "STNE 417-STG2" → "STNE417": the number part shared by a project's stages and its design folder. */
export function baseProjectNo(no: string | null | undefined): string {
  const n = normalizeProjectNo(no);
  return n.match(/^[A-Z]+\d+/)?.[0] ?? n;
}

export const SERVICE_LINE_SHORT: Record<string, string> = {
  store_maker: 'Store Maker', premium_store_fitout: 'Premium Store Fitout', design_build: 'Design & Build',
};
export const FOLDER_STATE_LABEL: Record<FolderState, string> = { working: 'Under Working', done: 'Done', missed: 'Deal Missed' };

/** One row of the Design table. `designId` null = no design record yet (a project or a server folder). */
export interface DesignRow {
  /** URL key: /design/<key>. The normalized number ("STNE309"), or F<hash> for a folder without one. */
  key: string;
  designId: string | null;
  projectId: string | null;
  projectNo: string;
  name: string | null;
  brand: string | null;
  region: string | null;
  projectType: string | null;
  storeType: string | null;
  types: string[];
  stage: DesignStage;
  stageSince: string | null;
  designerIds: string[];
  designStatus: string | null;
  todo: string | null;
  contact: string | null;
  notes: string | null;
  createdAt: string | null;
  /** The project's folder on the Design server (team Dropbox), when found. */
  folderPath: string | null;
  folderState: FolderState | null;
  serviceLine: string | null;
  client: string | null;
  /** The folder was picked by hand in Folder matching (not found by number). */
  folderLinked: boolean;
  /** Folder matching: marked as having no folder on the Design server. */
  noFolder: boolean;
  /** Put in the Archive from Folder matching. */
  archived: boolean;
}

function hashKey(s: string): string {
  let h = 0;
  for (const c of s.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) | 0;
  return `F${(h >>> 0).toString(36).toUpperCase()}`;
}

/** Stage of a row with no design record: from its server folder, else "Deal closed" for a project. */
function stageFromFolder(f: DesignFolder | null, hasProject: boolean): DesignStage {
  if (f?.state === 'missed') return 'deal_missed';
  if (hasProject || f?.state === 'done') return 'deal_closed';
  return f ? 'working_on_it' : STAGE_FOR_PROJECT_WITHOUT_DESIGN;
}

/**
 * The Design table: every system project once, then the pre-sale designs — design records and
 * Design-server folders no project matched. A folder joins a project / record by number
 * (STNE 309 = "309-N Broad St" in T Lines NE · Store Maker); every stage of a project number
 * (417, 417-STG2) shares its folder.
 */
export function mergeDesignRows(
  projects: SystemProject[], designs: DesignRecord[], folders: DesignFolder[] = [],
  /** Builds a folder for a hand-picked path the scan did not list (old layout). */
  fromPath: (path: string) => DesignFolder = path => ({ path, folder: path.split('/').pop() ?? path, serviceLine: null, tShop: false, region: null, state: null, client: null, code: null, title: path.split('/').pop() ?? path }),
): DesignRow[] {
  const byProject = new Map<string, DesignRecord>();
  const byNo = new Map<string, DesignRecord>();
  for (const d of designs) {
    if (d.project_id) byProject.set(d.project_id, d);
    else if (!byNo.has(normalizeProjectNo(d.project_no))) byNo.set(normalizeProjectNo(d.project_no), d);
  }
  // Under Working first, so a number filed twice (Working and Done) opens the live one.
  const order: Record<FolderState, number> = { working: 0, done: 1, missed: 2 };
  const folderByBase = new Map<string, DesignFolder>();
  const folderByPath = new Map(folders.map(f => [f.path.toLowerCase(), f]));
  // Folders picked by hand belong to their design — never a pre-sale row of their own.
  const linkedPaths = new Set(designs.filter(d => d.dropbox_folder_path).map(d => d.dropbox_folder_path!.toLowerCase()));
  /** The folder of a design: picked by hand, none, or found by number. */
  const folderOf = (d: DesignRecord | undefined, no: string): DesignFolder | null => {
    if (d?.no_folder) return null;
    if (d?.dropbox_folder_path) return folderByPath.get(d.dropbox_folder_path.toLowerCase()) ?? fromPath(d.dropbox_folder_path);
    return folderByBase.get(baseProjectNo(no)) ?? null;
  };
  for (const f of [...folders].sort((a, b) => order[a.state ?? 'working'] - order[b.state ?? 'working'])) {
    if (f.code && !folderByBase.has(baseProjectNo(f.code))) folderByBase.set(baseProjectNo(f.code), f);
  }
  const usedDesigns = new Set<string>();
  const usedFolders = new Set<string>();
  const keys = new Set<string>();
  const uniqueKey = (k: string) => { let u = k || 'X'; for (let i = 2; keys.has(u); i++) u = `${k}-${i}`; keys.add(u); return u; };

  const row = (base: { key: string; projectId: string | null; projectNo: string; fallbackName: string | null; fallbackBrand: string | null; region: string | null; types: string[]; createdAt: string | null }, d: DesignRecord | undefined, f: DesignFolder | null): DesignRow => {
    if (d) usedDesigns.add(d.id);
    if (f) usedFolders.add(f.path);
    const name = d?.name || base.fallbackName || f?.title || null;
    const brandGuess = base.fallbackBrand || f?.client || null;
    return {
      key: uniqueKey(base.key),
      designId: d?.id ?? null,
      projectId: base.projectId,
      projectNo: base.projectNo,
      name,
      // The customer / Dropbox brand folder is sometimes just the address — then no brand.
      brand: d?.brand || (brandGuess && normalizeProjectNo(brandGuess) !== normalizeProjectNo(name) ? brandGuess : null),
      region: base.region ?? d?.region ?? f?.region ?? regionFromProjectNo(base.projectNo),
      projectType: d?.project_type ?? null,
      storeType: d?.store_type ?? null,
      types: base.types,
      stage: d?.stage ?? stageFromFolder(f, !!base.projectId),
      stageSince: d?.stage_changed_at ?? null,
      designerIds: d?.designer_ids ?? [],
      designStatus: d?.design_status ?? null,
      todo: d?.todo ?? null,
      contact: d?.contact ?? null,
      notes: d?.notes ?? null,
      createdAt: d?.created_at ?? base.createdAt,
      folderPath: f?.path ?? null,
      folderState: f?.state ?? null,
      serviceLine: f?.serviceLine ?? null,
      client: f?.client ?? null,
      folderLinked: !!d?.dropbox_folder_path,
      noFolder: !!d?.no_folder,
      archived: !!d?.archived_at,
    };
  };

  const rows: DesignRow[] = projects.map(p => {
    let d = byProject.get(p.id);
    if (!d) { const n = byNo.get(normalizeProjectNo(p.code)); if (n && !usedDesigns.has(n.id)) d = n; }
    const f = folderOf(d, p.code);
    return row({
      key: normalizeProjectNo(p.code), projectId: p.id, projectNo: p.code, fallbackName: p.address || p.name,
      fallbackBrand: p.brand, region: p.region, types: p.categories ?? [], createdAt: p.created_at,
    }, d, f);
  });

  for (const d of designs) {
    // Linked to a project that is no longer listed (archived / in trash): it leaves with it.
    if (usedDesigns.has(d.id) || d.project_id) continue;
    const f = folderOf(d, d.project_no);
    rows.push(row({
      key: normalizeProjectNo(d.project_no), projectId: null, projectNo: d.project_no, fallbackName: null,
      fallbackBrand: null, region: null, types: [], createdAt: d.created_at,
    }, d, f && (d.dropbox_folder_path || !usedFolders.has(f.path)) ? f : null));
  }

  for (const f of folders) {
    if (usedFolders.has(f.path) || linkedPaths.has(f.path.toLowerCase())) continue;
    // A second folder of a number already shown (filed under Working and Done): not a new design.
    if (f.code && folderByBase.get(baseProjectNo(f.code)) !== f) continue;
    rows.push(row({
      key: f.code ? normalizeProjectNo(f.code) : hashKey(f.path), projectId: null, projectNo: f.code ?? f.folder,
      fallbackName: f.title, fallbackBrand: f.client, region: f.region, types: [], createdAt: null,
    }, undefined, f));
  }
  return rows;
}
