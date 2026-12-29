import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const { requireRole, logAudit, pingWebsite, rpc } = vi.hoisted(() => ({
  requireRole: vi.fn(), logAudit: vi.fn(), pingWebsite: vi.fn(async () => true), rpc: vi.fn(),
}));
vi.mock('@/lib/permissions/requireApi', () => ({ requireRole }));
vi.mock('@/lib/audit/log', () => ({ logAudit }));
vi.mock('@/lib/web-cms/revalidate', () => ({ pingWebsite }));

import { codeStatus, generateAccessCode, parseAccessCode, parsePrivacy, privacyColumns, setCodeProjects } from '@/lib/web-cms/accessCodes';
import { POST } from '@/app/api/web-cms/access-codes/route';
import { PUT as changeCode } from '@/app/api/web-cms/access-codes/[id]/code/route';
import { PATCH as patchProject, PUT as saveProject } from '@/app/api/web-cms/projects/[id]/route';

const ID = '11111111-1111-4111-8111-111111111111';
const [A, B, C] = ['a', 'b', 'c'].map(x => `${x.repeat(8)}-1111-4111-8111-111111111111`);
const SECRET = 'Sup3rSecretCode';
const req = (body: unknown) => new NextRequest('http://x/api', { method: 'POST', body: JSON.stringify(body) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

/** Table stub: selects answer from `rows`, writes are recorded. */
function fakeAdmin(rows: Record<string, unknown> = {}) {
  const writes: { table: string; op: string; value?: unknown; ids?: unknown }[] = [];
  const from = (table: string) => {
    let write: (typeof writes)[number] | null = null;
    const q: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(ok),
      maybeSingle: async () => ({ data: (rows[table] as unknown[] | undefined)?.[0] ?? null, error: null }),
      in: (_c: string, ids: unknown) => { if (write) write.ids = ids; return q; },
    };
    q.single = q.maybeSingle;
    for (const m of ['select', 'eq', 'order', 'limit']) q[m] = () => q;
    for (const op of ['delete', 'upsert', 'update', 'insert']) {
      q[op] = (value?: unknown) => { write = { table, op, value }; writes.push(write); return q; };
    }
    return q;
  };
  return { from, rpc, writes };
}

beforeEach(() => { vi.clearAllMocks(); rpc.mockResolvedValue({ data: ID, error: null }); });

describe('access code helpers', () => {
  it('generates 12 characters without look-alikes', () => {
    const all = Array.from({ length: 300 }, generateAccessCode);
    expect(all.every(c => /^[A-Za-z2-9]{12}$/.test(c) && !/[0Oo1lIi]/.test(c))).toBe(true);
    expect(new Set(all).size).toBe(300);
  });

  it('validates length after trimming', () => {
    expect('error' in parseAccessCode('  short12 ')).toBe(true);
    expect(parseAccessCode(' longenough ')).toEqual({ code: 'longenough' });
    expect('error' in parseAccessCode('ş'.repeat(40))).toBe(true); // 80 bytes, over the bcrypt limit
  });

  it('leaves privacy alone when it is not sent', () => {
    expect(parsePrivacy(undefined)).toEqual({ privacy: undefined });
    expect('error' in parsePrivacy({ isPrivate: true, codeIds: ['nope'] })).toBe(true);
  });

  it('keeps a region only on a private project', () => {
    expect('error' in parsePrivacy({ isPrivate: true, codeIds: [], region: 'EAST' })).toBe(true);
    expect(parsePrivacy({ isPrivate: true, codeIds: [], region: 'WEST' })).toEqual({ privacy: { isPrivate: true, codeIds: [], region: 'WEST' } });
    expect(privacyColumns({ isPrivate: true, codeIds: [], region: 'NE' })).toEqual({ is_private: true, region: 'NE' });
    expect(privacyColumns({ isPrivate: false, codeIds: [], region: 'NE' })).toEqual({ is_private: false, region: null });
    expect(privacyColumns({ isPrivate: false, codeIds: [] }, true)).toEqual({ is_private: false, region: null });
    expect(privacyColumns({ isPrivate: false, codeIds: [] })).toEqual({ is_private: false });
  });

  it('knows active, off and expired', () => {
    const now = Date.parse('2026-12-29T12:00:00Z');
    expect(codeStatus({ is_active: true, expires_at: null }, now)).toBe('active');
    expect(codeStatus({ is_active: true, expires_at: '2026-12-28T00:00:00Z' }, now)).toBe('expired');
    expect(codeStatus({ is_active: false, expires_at: null }, now)).toBe('off');
  });

  it('changes only links to private projects', async () => {
    // A and C are linked; C is public now. The user picks B instead of A.
    const admin = fakeAdmin({ web_project_access: [{ project_id: A }, { project_id: C }], web_projects: [{ id: A }, { id: B }] });
    expect(await setCodeProjects(admin, ID, [B])).toBeNull();
    expect(admin.writes).toEqual([
      { table: 'web_project_access', op: 'delete', value: undefined, ids: [A] },
      { table: 'web_project_access', op: 'upsert', value: [{ code_id: ID, project_id: B }] },
    ]);
    expect(await setCodeProjects(admin, ID, [C])).toMatch(/Only private/);
  });
});

describe('access code routes', () => {
  const allow = (role = 'marketing_manager', rows = {}) => {
    const admin = fakeAdmin(rows);
    requireRole.mockResolvedValue({ user: { id: 'u' }, role, admin, deny: null });
    return admin;
  };

  it('asks for the manage roles, so marketing_pr is refused before any write', async () => {
    requireRole.mockImplementation(async (roles: string[]) => ({ deny: roles.includes('marketing_pr') ? null : NextResponse.json({}, { status: 403 }) }));
    expect((await POST(req({ label: 'L', code: SECRET }))).status).toBe(403);
    expect((await changeCode(req({ code: SECRET }), params(ID))).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('creates through the RPC only and never logs or returns the code', async () => {
    const admin = allow();
    const res = await POST(req({ label: ' Prince ', code: SECRET }));
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith('web_set_access_code', { p_id: null, p_label: 'Prince', p_code: SECRET });
    expect(admin.writes).toEqual([]);
    expect(JSON.stringify(logAudit.mock.calls) + await res.text()).not.toContain(SECRET);
    expect(pingWebsite).toHaveBeenCalledOnce();
  });

  it('changes an existing code by id and never falls through to create', async () => {
    allow();
    expect((await changeCode(req({ code: SECRET }), params('null'))).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
    expect((await changeCode(req({ code: SECRET }), params(ID))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('web_set_access_code', { p_id: ID, p_label: null, p_code: SECRET });
    expect(JSON.stringify(logAudit.mock.calls)).not.toContain(SECRET);
  });

  it('lets only the manage roles set a region', async () => {
    const pr = allow('marketing_pr');
    expect((await patchProject(req({ region: 'NE' }), params(ID))).status).toBe(403);
    expect(pr.writes).toEqual([]);
    const gm = allow('general_manager');
    expect((await patchProject(req({ region: 'XX' }), params(ID))).status).toBe(400);
    expect(gm.writes).toEqual([]);
    expect((await patchProject(req({ region: 'NE' }), params(ID))).status).toBe(200);
    expect(gm.writes).toEqual([{ table: 'web_projects', op: 'update', value: { region: 'NE' } }]);
  });

  it('does not let marketing_pr change a project\'s privacy', async () => {
    const admin = allow('marketing_pr', { web_projects: [{ id: ID }] });
    const project = { title: 'T', category: 'c-store', location: 'X', is_published: false };
    const res = await saveProject(req({ project, privacy: { isPrivate: false, codeIds: [] } }), params(ID));
    expect(res.status).toBe(403);
    expect(admin.writes).toEqual([]);
  });
});
