import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { trustConnection } from '@/lib/trust/board';
import { maybeSyncTrustProduction } from '@/lib/trust/productionSync';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Live Trust → T-ERP (two-way link, GM 2026-12-29). The Trust System broadcasts every board change
// on its Supabase Realtime channels; the Production Board listens (useTrustLive) and, on a change,
// asks here for a sync, which copies it into T-ERP within seconds.
//   GET  → how to listen: the Trust System's own realtime config (what Trust gives its signed-in
//          users), for signed-in users with the Production Board or Payments.
//   POST → run the Trust sync now (unless one started in the last 3 s).

// Trust rooms the board's data lives in.
const ROOMS = ['projects', 'missing-extra', 'direct-orders'];

async function allowed() {
  const { user, unauth } = await requireUser();
  if (!user) return { deny: unauth };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: prof } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (prof as { role?: string } | null)?.role ?? null;
  const perms = await getRolePermissions(admin, role);
  if (!pageAllowed(role, perms, 'page.production') && !pageAllowed(role, perms, 'page.payments') && !pageAllowed(role, perms, 'page.supplier_total')) {
    return { deny: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { admin };
}

let configCache: { at: number; body: unknown } | null = null;

export async function GET() {
  const a = await allowed();
  if ('deny' in a) return a.deny;
  if (configCache && Date.now() - configCache.at < 600_000) return NextResponse.json(configCache.body);
  const conn = trustConnection();
  if ('error' in conn) return NextResponse.json({ enabled: false });
  const res = await fetch(`${conn.base}/realtime/config`, { headers: { 'X-API-Key': conn.key }, cache: 'no-store', signal: AbortSignal.timeout(10_000) }).catch(() => null);
  const c = await res?.json().catch(() => null) as { enabled?: boolean; url?: string; key?: string; channelPrefix?: string } | null;
  if (!res?.ok || !c?.enabled || !c.url || !c.key || !c.channelPrefix) return NextResponse.json({ enabled: false });
  const body = { enabled: true, url: c.url, key: c.key, topics: ROOMS.map(r => `${c.channelPrefix}:${r}`) };
  configCache = { at: Date.now(), body };
  return NextResponse.json(body);
}

export async function POST() {
  const a = await allowed();
  if ('deny' in a) return a.deny;
  const r = await maybeSyncTrustProduction(a.admin, 'live', 3);
  if (!r) return NextResponse.json({ ok: true, skipped: true });
  const changed = r.projects.created.length + r.projects.updated + r.rows.inserted + r.rows.updated + r.rows.archived + r.cases.written;
  return NextResponse.json({ ok: r.ok, changed });
}
