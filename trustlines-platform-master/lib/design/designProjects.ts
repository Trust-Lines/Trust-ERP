// Design → Projects (/design): one design record per project number, the way the Design list in
// ClickUp worked. Every project in the system is a row; designs that started before the deal
// closed (a number, no project yet) are rows too. Browser-safe — no server imports.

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

/** One row of the Design table. `designId` null = a system project with no design record yet. */
export interface DesignRow {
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
}

/**
 * Every system project once (with its design record when there is one — matched by project id,
 * else by number), then the design records no project matched: the pre-sale designs.
 */
export function mergeDesignRows(projects: SystemProject[], designs: DesignRecord[]): DesignRow[] {
  const byProject = new Map<string, DesignRecord>();
  const byNo = new Map<string, DesignRecord>();
  for (const d of designs) {
    if (d.project_id) byProject.set(d.project_id, d);
    else if (!byNo.has(normalizeProjectNo(d.project_no))) byNo.set(normalizeProjectNo(d.project_no), d);
  }
  const used = new Set<string>();
  const rows: DesignRow[] = projects.map(p => {
    let d = byProject.get(p.id);
    if (!d) {
      const n = byNo.get(normalizeProjectNo(p.code));
      if (n && !used.has(n.id)) d = n;
    }
    if (d) used.add(d.id);
    return {
      key: `p:${p.id}`,
      designId: d?.id ?? null,
      projectId: p.id,
      projectNo: p.code,
      name: d?.name || p.address || p.name,
      // The brand falls back to the customer / Dropbox brand folder, which is sometimes just the address.
      brand: d?.brand || (p.brand && normalizeProjectNo(p.brand) !== normalizeProjectNo(d?.name || p.address || p.name) ? p.brand : null),
      region: p.region ?? d?.region ?? null,
      projectType: d?.project_type ?? null,
      storeType: d?.store_type ?? null,
      types: p.categories ?? [],
      stage: d?.stage ?? STAGE_FOR_PROJECT_WITHOUT_DESIGN,
      stageSince: d?.stage_changed_at ?? null,
      designerIds: d?.designer_ids ?? [],
      designStatus: d?.design_status ?? null,
      todo: d?.todo ?? null,
      contact: d?.contact ?? null,
      notes: d?.notes ?? null,
      createdAt: d?.created_at ?? p.created_at,
    };
  });
  for (const d of designs) {
    // Linked to a project that is no longer listed (archived / in trash): it leaves with it.
    if (used.has(d.id) || d.project_id) continue;
    rows.push({
      key: `d:${d.id}`,
      designId: d.id,
      projectId: null,
      projectNo: d.project_no,
      name: d.name,
      brand: d.brand,
      region: d.region ?? regionFromProjectNo(d.project_no),
      projectType: d.project_type,
      storeType: d.store_type,
      types: [],
      stage: d.stage,
      stageSince: d.stage_changed_at,
      designerIds: d.designer_ids ?? [],
      designStatus: d.design_status,
      todo: d.todo,
      contact: d.contact,
      notes: d.notes,
      createdAt: d.created_at,
    });
  }
  return rows;
}
