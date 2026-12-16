// "Organize" proposal for Dropbox Matching: a project / deal found only in the old layout
// (Projects TO Orgnaize — "Presentation space" + "Work space") gets one suggested place in the new
// filing system: <main>/<company>/<T Lines region Projects>/<state>/<Clients/client | Individiuals>/<folder>.
// Pure — it only suggests a path. Nothing in Dropbox is moved by the app (docs/AGENTS.md §4).

import { dropboxRegionFolder, dropboxSectionForServiceLine } from '@/lib/regions';

export type OrganizeState = 'done' | 'working' | 'missed';

export interface OrganizeInput {
  mainRoot: string;              // e.g. /TRUSTLINES/TRUST LINES DS/Design/T LINES
  serviceLine: string | null;    // store_maker | premium_store_fitout | design_build
  region: string | null;         // TLINES_NE …
  state: OrganizeState;
  sources: string[];             // the old-layout folders of this project (best first)
}

export interface OrganizePlan {
  target: string;
  sources: string[];
  /** Parts we could not tell (company, region): the person picks them. */
  missing: string[];
}

const STATE_FOLDER: Record<OrganizeState, string> = { done: 'Done', working: 'Under Working', missed: 'Deal Missed' };
const CLIENTS = /^(\d+\s*-\s*)?clients?(\s+projects)?$/i;

/** "…/02 - CLIENTS/My market/409 - …" → "My market"; null for an individual project. */
export function oldLayoutClient(path: string): string | null {
  const segs = path.split('/').filter(Boolean);
  for (let i = segs.length - 3; i >= 0; i--) {
    if (CLIENTS.test(segs[i].trim())) return segs[i + 1];
  }
  return null;
}

export function organizePlan(input: OrganizeInput): OrganizePlan | null {
  const best = input.sources[0];
  if (!best) return null;
  const name = best.split('/').filter(Boolean).pop()!;
  const missing: string[] = [];
  const section = dropboxSectionForServiceLine(input.serviceLine);
  if (!section) missing.push('company');
  const region = dropboxRegionFolder(input.region);
  if (!region) missing.push('region');
  const client = oldLayoutClient(best);
  const group = client ? `Clients/${client}` : 'Individiuals'; // the drive's own spelling
  const target = [input.mainRoot.replace(/\/+$/, ''), section || '<company>', region || '<region>', STATE_FOLDER[input.state], group, name].join('/');
  return { target, sources: input.sources, missing };
}
