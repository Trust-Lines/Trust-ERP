import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { maybeSyncTrustProduction } from '@/lib/trust/productionSync';
import { loadTrustProjects } from '@/lib/trust/board';
import { followTrustRenames } from '@/lib/board/partialShip';
import { logAudit } from '@/lib/audit/log';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Every 5 minutes (vercel.json): the Trust System board (projects, rows, accounting, cases,
// MULTIPLIER) copied into T-ERP — the fallback when no one has the Production Board open (the board
// itself asks for a run on every load, at most every 45 s). Trust is read with GET only.
// Vercel calls it with `Authorization: Bearer $CRON_SECRET`.
export const maxDuration = 120;

async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const admin = createAdminClient() as any;
  // Partial shipments follow a project renamed in Trust (199). Cheap: open shipments only.
  const trust = await loadTrustProjects({ includeDone: true, fresh: true });
  const followed = trust.error ? null : await followTrustRenames(admin, trust.projects, p => logAudit({ actorId: null, ...p }));
  const r = await maybeSyncTrustProduction(admin, 'cron');
  if (!r) return NextResponse.json({ ok: true, skipped: 'ran recently', followed });
  return NextResponse.json({ ...r, followed }, { status: r.ok ? 200 : 500 });
}

export const GET = run;
export const POST = run;
