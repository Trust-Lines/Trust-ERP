import { NextRequest, NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { dropboxForPath } from '@/lib/dropbox/client';
import { dropboxErrorInfo, withDropboxRetry } from '@/lib/dropbox/errors';
import { requireDesignAccess } from '@/lib/design/projectsApi';
import { designFolderForKey } from '@/lib/design/loadDesignRows';
import { approvalForItem, DESIGN_APPROVALS_ENABLED, proposalVersions, type DesignApproval } from '@/lib/design/approvals';
import { pageAllowed } from '@/lib/permissions/catalog';
import { getRolePermissions } from '@/lib/permissions/server';

/* eslint-disable @typescript-eslint/no-explicit-any */

type Params = { params: Promise<{ key: string }> };

// Design → a design's page → approval boxes (migration 191). GET: the ticked boxes and the proposal's
// version folders (read live from the Design server). POST { item, version?, approved }: tick or
// untick — only with that box's Roles switch (sign.design_*). Nothing on the server is changed.

const NOT_READY = 'Approvals are not ready — run migration 191_design_approvals.sql.';
const missing = (e: any) => e?.code === '42P01' || e?.code === 'PGRST205';

async function versionsOf(root: string): Promise<string[]> {
  try {
    const dbx = await dropboxForPath(root);
    const res = await withDropboxRetry(() => dbx.filesListFolder({ path: `${root}/3-Design proposal`, include_deleted: false }));
    return proposalVersions(res.result.entries.filter((e: any) => e['.tag'] === 'folder').map((e: any) => e.name as string));
  } catch (e) {
    if (dropboxErrorInfo(e).notFound) return [];
    throw e;
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  const { admin, deny } = await requireDesignAccess(false);
  if (deny) return deny;
  const { key: raw } = await params;
  const key = decodeURIComponent(raw);
  const { root } = await designFolderForKey(admin, key);
  const { data, error } = await admin.from('design_approvals')
    .select('item, version, approved_by, approved_at').eq('design_key', key).is('revoked_at', null);
  if (error) return NextResponse.json(missing(error) ? { approvals: [], versions: [], notReady: NOT_READY } : { error: 'Could not load approvals' }, { status: missing(error) ? 200 : 500 });
  const rows = (data ?? []) as { item: string; version: string; approved_by: string | null; approved_at: string }[];
  const ids = [...new Set(rows.map(r => r.approved_by).filter(Boolean))] as string[];
  const { data: people } = ids.length ? await admin.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const name = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map(p => [p.id, p.full_name]));
  const approvals: DesignApproval[] = rows.map(r => ({
    item: r.item as DesignApproval['item'], version: r.version, approvedBy: r.approved_by,
    approvedByName: r.approved_by ? name.get(r.approved_by) ?? null : null, approvedAt: r.approved_at,
  }));
  let versions: string[] = [];
  try { if (root) versions = await versionsOf(root); } catch (e) { console.error('[design approvals versions]', dropboxErrorInfo(e).summary); }
  return NextResponse.json({ approvals, versions, notReady: null });
}

export async function POST(req: NextRequest, { params }: Params) {
  const { user, admin, deny } = await requireDesignAccess(false);
  if (deny) return deny;
  if (!DESIGN_APPROVALS_ENABLED) return NextResponse.json({ error: 'Design approvals are not in use yet' }, { status: 403 });
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const def = approvalForItem(body.item);
  if (!def) return NextResponse.json({ error: 'Unknown approval' }, { status: 400 });
  const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (profile as { role?: string } | null)?.role ?? null;
  if (!role || !pageAllowed(role, await getRolePermissions(admin, role), def.perm)) {
    return NextResponse.json({ error: 'You cannot approve this' }, { status: 403 });
  }
  const { key: raw } = await params;
  const key = decodeURIComponent(raw);
  const { row, root } = await designFolderForKey(admin, key);
  if (!row || !root) return NextResponse.json({ error: 'No folder on the Design server for this design' }, { status: 404 });

  let version = '';
  if (def.perVersion) {
    version = typeof body.version === 'string' ? body.version.trim() : '';
    const versions = await versionsOf(root).catch(() => null);
    if (!versions) return NextResponse.json({ error: 'Could not read the Design proposal folder' }, { status: 502 });
    const hit = versions.length === 0 && version === '' ? '' : versions.find(v => v.toLowerCase() === version.toLowerCase());
    if (hit === undefined) return NextResponse.json({ error: 'No such version folder' }, { status: 400 });
    version = hit;
  }
  const approved = body.approved !== false;
  const resource = `design:${row.projectNo}:${def.item}${version ? `:${version}` : ''}`;

  if (approved) {
    const { error } = await admin.from('design_approvals').insert({
      design_key: key, project_id: row.projectId, item: def.item, version,
      folder_path: `${root}/${def.folder}${version ? `/${version}` : ''}`, approved_by: user.id,
    });
    if (error && error.code !== '23505') {
      if (missing(error)) return NextResponse.json({ error: NOT_READY }, { status: 409 });
      console.error('[design approvals POST]', error.code, error.message);
      return NextResponse.json({ error: 'Could not save the approval' }, { status: 500 });
    }
    if (!error) await logAudit({ actorId: user.id, action: 'design.approved', projectId: row.projectId, resource, newValue: { item: def.item, version } });
  } else {
    const { error } = await admin.from('design_approvals')
      .update({ revoked_at: new Date().toISOString(), revoked_by: user.id })
      .eq('design_key', key).eq('item', def.item).ilike('version', version.replace(/[\\%_]/g, '\\$&')).is('revoked_at', null);
    if (error) {
      if (missing(error)) return NextResponse.json({ error: NOT_READY }, { status: 409 });
      console.error('[design approvals revoke]', error.code, error.message);
      return NextResponse.json({ error: 'Could not remove the approval' }, { status: 500 });
    }
    await logAudit({ actorId: user.id, action: 'design.approval_removed', projectId: row.projectId, resource, oldValue: { item: def.item, version } });
  }
  return NextResponse.json({ ok: true });
}
