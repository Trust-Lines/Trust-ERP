// Operations → Folder matching (/projects/folders): tie each project to its Supply folder in the team
// Dropbox (projects.dropbox_root_path), the way Design → Folder matching does for the Design server.
// The candidates are the Dropbox Matching scores (lib/dropbox/match). Nothing in Dropbox changes.
import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { requireUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { PROJECTS_FALLBACK_ROOTS, PROJECTS_MAIN_ROOTS, projectFolders, scanStatus, underRoots } from '@/lib/dropbox/folderScan';
import { matchProject, type MatchProject } from '@/lib/dropbox/match';

/* eslint-disable @typescript-eslint/no-explicit-any */

export const SUPPLY_FOLDERS_KEY = 'page.supply_folders';

/** API guard: Roles → "Supply · Folder matching" (GM until set). */
export async function requireSupplyFolders(): Promise<
  | { user: User; admin: any; deny: null }
  | { user: null; admin: null; deny: NextResponse }
> {
  const { user, unauth } = await requireUser();
  if (!user) return { user: null, admin: null, deny: unauth as NextResponse };
  const admin = createAdminClient() as any;
  const { data } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (data as { role?: string } | null)?.role ?? null;
  if (!role || !pageAllowed(role, await getRolePermissions(admin, role), SUPPLY_FOLDERS_KEY)) {
    return { user: null, admin: null, deny: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { user, admin, deny: null };
}

export const SUPPLY_ROOTS = [...PROJECTS_MAIN_ROOTS, ...PROJECTS_FALLBACK_ROOTS];

export function insideSupplyRoots(path: string): boolean {
  const p = path.toLowerCase().replace(/\/+$/, '');
  if (p.split('/').some(s => s === '..' || s === '.')) return false;
  return SUPPLY_ROOTS.some(r => p.startsWith(r.toLowerCase().replace(/\/+$/, '') + '/'));
}

/** A project's inner folders (1-Finalization …) are not project folders. */
export const isSupplyCandidate = (path: string) => !/\/\d-(finalization|construction document|production & delivery|installation)(\/|$)/i.test(path);

export interface SupplyMatchRow {
  id: string; code: string; name: string | null; path: string | null;
  /** linked = stored folder exists in the scan; no_folder = marked; else needs a folder. */
  state: 'linked' | 'no_folder' | 'needs';
  candidates: { path: string; score: number; reasons: string[] }[];
}

export async function loadSupplyMatching(admin: any): Promise<{ rows: SupplyMatchRow[]; scannedAt: string | null }> {
  const [status, all, projRes, linkRes] = await Promise.all([
    scanStatus(admin),
    projectFolders(admin),
    admin.from('projects').select('id, code, name, region, service_line, current_stage, dropbox_root_path').is('deleted_at', null).order('code'),
    admin.from('dropbox_project_links').select('project_id, status, path'),
  ]);
  const folders = all.filter((f: any) => underRoots(f.path_lower, SUPPLY_ROOTS));
  const scanned = new Set(folders.map((f: any) => f.path_lower));
  const links = new Map(((linkRes.data ?? []) as { project_id: string; status: string }[]).map(l => [l.project_id, l]));
  const rows = ((projRes.data ?? []) as MatchProject[]).map(p => {
    const m = matchProject(p, folders, scanned, PROJECTS_FALLBACK_ROOTS);
    const state: SupplyMatchRow['state'] = links.get(p.id)?.status === 'no_folder' && !p.dropbox_root_path ? 'no_folder'
      : p.dropbox_root_path && insideSupplyRoots(p.dropbox_root_path) ? 'linked' : 'needs';
    return { id: p.id, code: p.code ?? '', name: p.name, path: p.dropbox_root_path, state, candidates: m.candidates };
  });
  return { rows, scannedAt: status.meta?.finishedAt ?? null };
}
