// The Design server (\\Trust-Supply\Design\TLines, mirrored in the team Dropbox at
// /TRUSTLINES/TRUST LINES DS/Design/T LINES) files every design project as
//   [4-T Shop/]<n-Service line>/T Lines <region> Projects/<Under Working|Done|Deal Missed>/
//     Individiuals/<folder>   or   Clients/<client>/<folder>
// and each project folder holds the same eight folders (DESIGN_FOLDER_TABS). Pure — no I/O.

import { REGIONS, SERVICE_LINES } from '@/lib/regions';

export type FolderState = 'working' | 'done' | 'missed';

export interface DesignFolder {
  /** Dropbox path as displayed (team Dropbox). */
  path: string;
  /** Folder name, e.g. "309-N Broad St, Connecticut, USA". */
  folder: string;
  serviceLine: string | null;   // store_maker | premium_store_fitout | design_build
  tShop: boolean;
  region: string | null;        // TLINES_NE …
  /** Under Working / Done / Deal Missed — null for a folder outside the filing system (old layout). */
  state: FolderState | null;
  client: string | null;        // Clients/<client>
  /** Project number the folder stands for ("STNE 309"), or null when the name carries none. */
  code: string | null;
  /** The folder name without its number: the store / address. */
  title: string;
}

const STATE: Record<string, FolderState> = { 'under working': 'working', done: 'done', 'deal missed': 'missed' };

/** The eight folders of a design project, in server order — the tabs of the design page. */
export const DESIGN_FOLDER_TABS: { folder: string; label: string }[] = [
  { folder: '1-Plan Layout', label: 'Plan Layout' },
  { folder: '2-Estimate', label: 'Estimate' },
  { folder: '3-Design proposal', label: 'Design Proposal' },
  { folder: '4-Dimension Plan', label: 'Dimension Plan' },
  { folder: '5-MatterPort', label: 'MatterPort' },
  { folder: '6-Images & Videos', label: 'Images & Videos' },
  { folder: '7-Branding Requirements', label: 'Branding' },
  { folder: '8-Equipment', label: 'Equipment' },
];

/** Splits a folder name into its number and the rest: "DSSE540-Duluth…", "309-N Broad St…", "522,New Britain…". */
export function splitFolderName(name: string): { letters: string | null; digits: string | null; rest: string } {
  const m = name.trim().match(/^([A-Za-z]{3,5})?\s*(\d{2,5})(?![\d])\s*[-,_.\s]*\s*(.*)$/);
  if (!m) return { letters: null, digits: null, rest: name.trim() };
  return { letters: m[1]?.toUpperCase() ?? null, digits: m[2], rest: m[3].trim() };
}

/**
 * A design project folder from its Dropbox path, or null for anything that isn't one
 * (the tree's own levels, a project's inner folders, "Projects TO Orgnaize").
 */
export function parseDesignFolder(pathDisplay: string, root: string): DesignFolder | null {
  const r = root.replace(/\/+$/, '');
  if (!pathDisplay.toLowerCase().startsWith(r.toLowerCase() + '/')) return null;
  let segs = pathDisplay.slice(r.length + 1).split('/').filter(Boolean);
  const tShop = /^\d+\s*-\s*t\s*shop$/i.test(segs[0] ?? '');
  if (tShop) segs = segs.slice(1);
  const line = SERVICE_LINES.find(s => s.dropboxSection.toLowerCase() === (segs[0] ?? '').toLowerCase());
  const regionM = (segs[1] ?? '').match(/^T Lines\s+(\S+)\s+Projects$/i);
  const region = regionM ? REGIONS.find(x => x.dropboxShort.toLowerCase() === regionM[1].toLowerCase()) ?? null : null;
  const state = STATE[(segs[2] ?? '').toLowerCase()];
  if (!line || !regionM || !state) return null;
  let client: string | null = null;
  let folder: string | undefined;
  if (/^individ/i.test(segs[3] ?? '') && segs.length === 5) folder = segs[4];
  else if (/^clients?$/i.test(segs[3] ?? '') && segs.length === 6) { client = segs[4]; folder = segs[5]; }
  if (!folder) return null;

  const { letters, digits, rest } = splitFolderName(folder);
  // Template leftovers filed one level too high ("ST", "ST - Copy", "1-Plan Layout" …): not projects.
  if (!digits && (/^ST(\s*-\s*copy)?$/i.test(folder.trim()) || DESIGN_FOLDER_TABS.some(t => t.folder.toLowerCase() === folder.trim().toLowerCase()))) return null;
  let code: string | null = null;
  if (digits) {
    const prefix = letters && /^(ST|PS|DS)(NE|SE|NW|W)$/.test(letters) ? letters : `${line.codeShort}${region?.codeShort ?? ''}`;
    code = `${prefix} ${digits}`;
  }
  return {
    path: pathDisplay, folder, serviceLine: line.value, tShop, region: region?.code ?? null, state, client, code,
    title: rest || folder,
  };
}

/**
 * A folder picked by hand in Folder matching: parsed when it sits in the filing system, otherwise
 * (the old "Projects TO Orgnaize" layout) just its name.
 */
export function designFolderFromPath(path: string, roots: string[]): DesignFolder {
  for (const r of roots) {
    const f = parseDesignFolder(path, r);
    if (f) return f;
  }
  const folder = path.split('/').filter(Boolean).pop() ?? path;
  const { rest } = splitFolderName(folder);
  return { path, folder, serviceLine: null, tShop: false, region: null, state: null, client: null, code: null, title: rest || folder };
}

/** The team-Dropbox path as the Design server shows it: \\Trust-Supply\Design\TLines\… */
export function serverPathOf(path: string): string {
  const m = path.match(/^\/TRUSTLINES\/TRUST LINES DS\/Design\/(.*)$/i);
  if (!m) return path;
  return `\\\\Trust-Supply\\Design\\${m[1].replace(/^T LINES(\/|$)/i, 'TLines$1').replace(/\//g, '\\')}`;
}
