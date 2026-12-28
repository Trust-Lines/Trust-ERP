import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { requireUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import {
  DESIGN_PROJECT_TYPES, DESIGN_REGIONS, DESIGN_STATUSES, DESIGN_TODOS, isDesignStage,
} from '@/lib/design/designProjects';

/* eslint-disable @typescript-eslint/no-explicit-any */

export const DESIGN_EDIT_KEY = 'edit.design';
export const DESIGN_PROJECT_COLS = 'id, project_no, project_id, name, brand, region, project_type, store_type, stage, stage_changed_at, designer_ids, design_status, todo, contact, notes, created_at';
export const DESIGN_PROJECTS_NOT_READY = 'Design projects are not ready — run migration 189_design_projects.sql.';

/** API guard for Design → Projects writes: the Design page plus Roles → "Edit design projects". */
export async function requireDesignEditor(): Promise<
  | { user: User; admin: any; deny: null }
  | { user: null; admin: null; deny: NextResponse }
> {
  const { user, unauth } = await requireUser();
  if (!user) return { user: null, admin: null, deny: unauth as NextResponse };
  const admin = createAdminClient() as any;
  const { data } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (data as { role?: string } | null)?.role ?? null;
  const perms = await getRolePermissions(admin, role);
  if (!role || !pageAllowed(role, perms, 'page.design') || !pageAllowed(role, perms, DESIGN_EDIT_KEY)) {
    return { user: null, admin: null, deny: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { user, admin, deny: null };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (v: unknown, max: number) => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : '';
  return s || null;
};
const oneOf = (v: unknown, list: string[]) => (typeof v === 'string' && list.includes(v) ? v : null);

/**
 * The editable fields present in `body`, cleaned. Unknown choices become null; a bad stage or
 * designer list is an error. Only keys the body carries are returned (PATCH semantics).
 */
export function designPatch(body: Record<string, unknown>): { patch: Record<string, unknown>; error: string | null } {
  const patch: Record<string, unknown> = {};
  if ('name' in body) patch.name = text(body.name, 300);
  if ('brand' in body) patch.brand = text(body.brand, 200);
  if ('region' in body) patch.region = oneOf(body.region, DESIGN_REGIONS);
  if ('project_type' in body) patch.project_type = oneOf(body.project_type, DESIGN_PROJECT_TYPES);
  if ('store_type' in body) patch.store_type = text(body.store_type, 80);
  if ('design_status' in body) patch.design_status = oneOf(body.design_status, DESIGN_STATUSES);
  if ('todo' in body) patch.todo = oneOf(body.todo, DESIGN_TODOS);
  if ('contact' in body) patch.contact = text(body.contact, 2000);
  if ('notes' in body) patch.notes = text(body.notes, 4000);
  if ('stage' in body) {
    if (!isDesignStage(body.stage)) return { patch, error: 'Unknown stage' };
    patch.stage = body.stage;
  }
  if ('designer_ids' in body) {
    const ids = Array.isArray(body.designer_ids) ? body.designer_ids : null;
    if (!ids || ids.length > 20 || !ids.every(i => typeof i === 'string' && UUID.test(i))) return { patch, error: 'Bad designer list' };
    patch.designer_ids = [...new Set(ids as string[])];
  }
  return { patch, error: null };
}

export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** Postgres unique violation — this number / project already has a design. */
export const isDuplicate = (e: { code?: string } | null | undefined) => e?.code === '23505';
export const tableMissing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || /does not exist|schema cache/i.test(e.message ?? ''));

/** API guard for reading Design pages (and, with `write`, adding files): page.design (+ edit.design). */
export async function requireDesignAccess(write: boolean): Promise<
  | { user: User; admin: any; deny: null }
  | { user: null; admin: null; deny: NextResponse }
> {
  if (write) return requireDesignEditor();
  const { user, unauth } = await requireUser();
  if (!user) return { user: null, admin: null, deny: unauth as NextResponse };
  const admin = createAdminClient() as any;
  const { data } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (data as { role?: string } | null)?.role ?? null;
  if (!role || !pageAllowed(role, await getRolePermissions(admin, role), 'page.design')) {
    return { user: null, admin: null, deny: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { user, admin, deny: null };
}

export const DESIGN_FOLDERS_KEY = 'page.design_folders';

/** API guard for Design → Folder matching (Roles → "Design · Folder matching"; GM by default). */
export async function requireDesignFolders(): Promise<
  | { user: User; admin: any; deny: null }
  | { user: null; admin: null; deny: NextResponse }
> {
  const { user, unauth } = await requireUser();
  if (!user) return { user: null, admin: null, deny: unauth as NextResponse };
  const admin = createAdminClient() as any;
  const { data } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (data as { role?: string } | null)?.role ?? null;
  if (!role || !pageAllowed(role, await getRolePermissions(admin, role), DESIGN_FOLDERS_KEY)) {
    return { user: null, admin: null, deny: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { user, admin, deny: null };
}
