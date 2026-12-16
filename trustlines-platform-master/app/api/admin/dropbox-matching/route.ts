import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/server';
import { createRawAdminClient } from '@/lib/supabase/admin';
import { roleCan } from '@/lib/permissions/server';
import { logAudit } from '@/lib/audit/log';
import { getDropboxClient, getProjectsDropboxClient, projectsDropboxConfigured } from '@/lib/dropbox/client';
import { dropboxErrorInfo, dropboxErrorMessage } from '@/lib/dropbox/errors';
import { dealKey, matchProject, type MatchProject } from '@/lib/dropbox/match';
import { organizePlan, type OrganizeState } from '@/lib/dropbox/organize';
import { serviceLineFromCode } from '@/lib/regions';
import {
  DESIGN_FALLBACK_ROOTS, DESIGN_MAIN_ROOTS, PROJECTS_FALLBACK_ROOTS, PROJECTS_MAIN_ROOTS, PROJECTS_SCAN_ROOTS, SCAN_ROOTS,
  projectFolders, resetScan, scanStatus, scanStep, underRoots,
} from '@/lib/dropbox/folderScan';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Admin "Dropbox Matching": scan the connected Dropbox's folder tree, score each project (and, on
// the Design tab, each deal) against it, and let a person link the right folder. Linking changes
// only the stored path (projects.dropbox_root_path / dropbox_design_links) + audit — nothing in
// Dropbox is created, moved or renamed here.
// The drive is the team (projects) Dropbox when its app is configured, else the first account.
// The first (Archive) account stays connected for system data, backups, Marketing, Sales and IT;
// it is shown here but never searched for project folders.
export const maxDuration = 300;
const PERM = 'page.dropbox_wizard';

type Kind = 'projects' | 'design';

async function guard() {
  const { user, unauth } = await requireUser();
  if (!user) return { user: null, admin: null, deny: unauth as NextResponse };
  const admin = createRawAdminClient() as any;
  const { data } = await admin.from('profiles').select('role').eq('id', user.id).single();
  if (!(await roleCan(admin, (data as { role?: string } | null)?.role, PERM))) {
    return { user: null, admin: null, deny: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { user, admin, deny: null };
}

const team = () => projectsDropboxConfigured();
const scanRoots = () => (team() ? PROJECTS_SCAN_ROOTS : SCAN_ROOTS);
/** Where a tab searches: its main place, then its fallback (old layout). */
function places(kind: Kind): { main: string[]; fallback: string[] } {
  if (!team()) return { main: SCAN_ROOTS, fallback: [] };
  return kind === 'design'
    ? { main: DESIGN_MAIN_ROOTS, fallback: DESIGN_FALLBACK_ROOTS }
    : { main: PROJECTS_MAIN_ROOTS, fallback: PROJECTS_FALLBACK_ROOTS };
}
const missingTable = (m?: string) => !!m && /dropbox_folder_index|dropbox_project_links|dropbox_design_links|schema cache|does not exist/i.test(m);
const accountOf = (a: any) => (a ? { name: a.name?.display_name, email: a.email, team: a.team?.name ?? null } : null);

async function existingPaths(admin: any, paths: (string | null | undefined)[]): Promise<Set<string>> {
  const stored = [...new Set(paths.map(p => p?.toLowerCase().replace(/\/+$/, '')).filter(Boolean))] as string[];
  const out = new Set<string>();
  for (let i = 0; i < stored.length; i += 100) {
    const { data } = await admin.from('dropbox_folder_index').select('path_lower').in('path_lower', stored.slice(i, i + 100));
    for (const r of data ?? []) out.add(r.path_lower);
  }
  return out;
}

export async function GET(req: NextRequest) {
  const { admin, deny } = await guard();
  if (deny) return deny;
  const kind: Kind = req.nextUrl.searchParams.get('kind') === 'design' ? 'design' : 'projects';
  try {
    const dbx = await getProjectsDropboxClient();
    const { main, fallback } = places(kind);
    const [acct, mainAcct, status, allFolders] = await Promise.all([
      dbx.usersGetCurrentAccount().then(r => r.result).catch(() => null),
      team() ? getDropboxClient().usersGetCurrentAccount().then(r => r.result).catch(() => null) : Promise.resolve(null),
      scanStatus(admin),
      projectFolders(admin),
    ]);
    const folders = allFolders.filter(f => underRoots(f.path_lower, [...main, ...fallback]));
    const mainRoot = main[0] ?? '';

    let rows: any[];
    if (kind === 'design') {
      const [oppRes, linkRes] = await Promise.all([
        admin.from('opportunities').select('id, title, region, stage, external_project_code').is('deleted_at', null).not('external_project_code', 'is', null).order('external_project_code'),
        admin.from('dropbox_design_links').select('opportunity_id, status, path, decided_at, decided_by'),
      ]);
      if (linkRes.error && missingTable(linkRes.error.message)) {
        return NextResponse.json({ error: 'Run migration 177_dropbox_design_links.sql first.' }, { status: 503 });
      }
      const links = new Map(((linkRes.data ?? []) as any[]).map(l => [l.opportunity_id, l]));
      const opps = (oppRes.data ?? []) as any[];
      const existing = await existingPaths(admin, [...links.values()].map(l => l.path));
      rows = opps.map(o => {
        const link = links.get(o.id) ?? null;
        const code = o.external_project_code as string;
        const mp: MatchProject = {
          id: o.id, code: dealKey(code), name: `${dealKey(code)} - ${o.title ?? ''}`, region: o.region,
          service_line: serviceLineFromCode(code), current_stage: o.stage === 'closed_won' ? 'delivered' : o.stage,
          dropbox_root_path: link?.path ?? null, lost: o.stage === 'closed_lost',
        };
        const m = status.folders ? matchProject(mp, folders, existing, fallback) : { status: 'none', candidates: [] as any[], fallback: false };
        const state: OrganizeState = o.stage === 'closed_lost' ? 'missed' : o.stage === 'closed_won' ? 'done' : 'working';
        return {
          project: { id: o.id, code, name: o.title, path: link?.path ?? null, stage: o.stage },
          link,
          status: m.status, candidates: m.candidates,
          organize: m.fallback && m.status !== 'linked'
            ? organizePlan({ mainRoot, serviceLine: mp.service_line, region: o.region, state, sources: m.candidates.map((c: any) => c.path) })
            : null,
        };
      });
    } else {
      const [projRes, linkRes] = await Promise.all([
        admin.from('projects').select('id, code, name, region, service_line, current_stage, dropbox_root_path').is('deleted_at', null).order('code'),
        admin.from('dropbox_project_links').select('project_id, status, path, decided_at, decided_by'),
      ]);
      if (linkRes.error && missingTable(linkRes.error.message)) {
        return NextResponse.json({ error: 'Run migration 149_dropbox_folder_index.sql first.' }, { status: 503 });
      }
      const projects = (projRes.data ?? []) as MatchProject[];
      const existing = await existingPaths(admin, projects.map(p => p.dropbox_root_path));
      const links = new Map(((linkRes.data ?? []) as { project_id: string }[]).map(l => [l.project_id, l]));
      rows = projects.map(p => {
        const m = status.folders ? matchProject(p, folders, existing, fallback) : { status: 'none', candidates: [] as any[], fallback: false };
        return {
          project: { id: p.id, code: p.code, name: p.name, path: p.dropbox_root_path },
          link: links.get(p.id) ?? null,
          status: m.status, candidates: m.candidates,
          organize: m.fallback && m.status !== 'linked'
            ? organizePlan({ mainRoot, serviceLine: p.service_line, region: p.region, state: p.current_stage === 'delivered' ? 'done' : 'working', sources: m.candidates.map((c: any) => c.path) })
            : null,
        };
      });
    }

    return NextResponse.json({
      kind,
      account: accountOf(acct),
      // The other connected account (Archive): kept for system data, not part of matching.
      systemAccount: accountOf(mainAcct),
      scan: status, rows,
      roots: main, fallbackRoots: fallback,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (missingTable(msg)) return NextResponse.json({ error: 'Run migrations 149 and 177 (Dropbox matching) first.' }, { status: 503 });
    return NextResponse.json({ error: dropboxErrorMessage(e) }, { status: 502 });
  }
}

// { action: 'scan' }                              list the next slice of folders (call until done)
// { action: 'rescan' }                            forget the index and start over
// { kind?, action: 'link', projectId, path }      this folder is the project's / deal's (checked in Dropbox first)
// { action: 'confirm', projectId }                the stored folder is right (projects)
// { kind?, action: 'no_folder', projectId, note? } no folder on this drive
// { kind?, action: 'undo', projectId }            forget the decision
// kind 'design': projectId is an opportunity id and the decision goes to dropbox_design_links.
export async function POST(req: NextRequest) {
  const { user, admin, deny } = await guard();
  if (deny) return deny;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? '');
  const kind: Kind = body.kind === 'design' ? 'design' : 'projects';
  const id = typeof body.projectId === 'string' ? body.projectId : '';

  try {
    const dbx = await getProjectsDropboxClient();
    if (action === 'scan') return NextResponse.json(await scanStep(admin, dbx, undefined, scanRoots()));
    if (action === 'rescan') { await resetScan(admin, dbx, scanRoots()); return NextResponse.json(await scanStatus(admin)); }
    if (!id) return NextResponse.json({ error: 'projectId required' }, { status: 400 });

    /** A real folder on the projects drive (its display path), or an error response. */
    const realFolder = async (raw: unknown): Promise<string | NextResponse> => {
      const path = String(raw ?? '').trim().replace(/\/+$/, '');
      if (!path.startsWith('/')) return NextResponse.json({ error: 'A Dropbox path starts with /' }, { status: 400 });
      try {
        const meta = await dbx.filesGetMetadata({ path });
        if (meta.result['.tag'] !== 'folder') return NextResponse.json({ error: 'That path is a file, not a folder' }, { status: 400 });
        return meta.result.path_display ?? path;
      } catch (e) {
        if (dropboxErrorInfo(e).notFound) return NextResponse.json({ error: 'No such folder in Dropbox' }, { status: 404 });
        throw e;
      }
    };

    if (kind === 'design') {
      const { data: opp } = await admin.from('opportunities').select('id, external_project_code').eq('id', id).is('deleted_at', null).maybeSingle();
      if (!opp) return NextResponse.json({ error: 'Deal not found' }, { status: 404 });
      const { data: prev } = await admin.from('dropbox_design_links').select('path').eq('opportunity_id', id).maybeSingle();
      const decide = (status: 'confirmed' | 'no_folder', path: string | null, note?: string) =>
        admin.from('dropbox_design_links').upsert({ opportunity_id: id, status, path, decided_by: user!.id, decided_at: new Date().toISOString(), note: note ?? null });
      const resource = opp.external_project_code ?? id;

      if (action === 'link') {
        const real = await realFolder(body.path);
        if (typeof real !== 'string') return real;
        const { error } = await decide('confirmed', real);
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        await logAudit({ actorId: user!.id, action: 'opportunity.design_folder_linked', resource, oldValue: { path: prev?.path ?? null }, newValue: { path: real } });
        return NextResponse.json({ ok: true, path: real });
      }
      if (action === 'no_folder') {
        const { error } = await decide('no_folder', null, typeof body.note === 'string' ? body.note.slice(0, 300) : undefined);
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        await logAudit({ actorId: user!.id, action: 'opportunity.design_no_folder', resource });
        return NextResponse.json({ ok: true });
      }
      if (action === 'undo') {
        await admin.from('dropbox_design_links').delete().eq('opportunity_id', id);
        await logAudit({ actorId: user!.id, action: 'opportunity.design_folder_unlinked', resource, oldValue: { path: prev?.path ?? null } });
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }

    const { data: proj } = await admin.from('projects').select('id, code, dropbox_root_path').eq('id', id).is('deleted_at', null).single();
    if (!proj) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    const decide = (status: 'confirmed' | 'no_folder', path: string | null, note?: string) =>
      admin.from('dropbox_project_links').upsert({ project_id: id, status, path, decided_by: user!.id, decided_at: new Date().toISOString(), note: note ?? null });

    if (action === 'link') {
      const real = await realFolder(body.path);
      if (typeof real !== 'string') return real;
      const { error } = await admin.from('projects').update({ dropbox_root_path: real }).eq('id', id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await decide('confirmed', real);
      await logAudit({ actorId: user!.id, action: 'project.dropbox_relinked', projectId: id, resource: proj.code, oldValue: { path: proj.dropbox_root_path }, newValue: { path: real } });
      return NextResponse.json({ ok: true, path: real });
    }

    if (action === 'confirm') {
      if (!proj.dropbox_root_path) return NextResponse.json({ error: 'No stored folder to confirm' }, { status: 400 });
      await decide('confirmed', proj.dropbox_root_path);
      await logAudit({ actorId: user!.id, action: 'project.dropbox_confirmed', projectId: id, resource: proj.code, newValue: { path: proj.dropbox_root_path } });
      return NextResponse.json({ ok: true });
    }

    if (action === 'no_folder') {
      await decide('no_folder', null, typeof body.note === 'string' ? body.note.slice(0, 300) : undefined);
      await logAudit({ actorId: user!.id, action: 'project.dropbox_no_folder', projectId: id, resource: proj.code });
      return NextResponse.json({ ok: true });
    }

    if (action === 'undo') {
      await admin.from('dropbox_project_links').delete().eq('project_id', id);
      return NextResponse.json({ ok: true });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (missingTable(msg)) return NextResponse.json({ error: 'Run migrations 149 and 177 (Dropbox matching) first.' }, { status: 503 });
    console.error('[dropbox-matching]', action, msg);
    return NextResponse.json({ error: dropboxErrorMessage(e) }, { status: 502 });
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
