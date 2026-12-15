import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runDataAlerts } from '@/lib/dataAlerts/run';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Daily: the system checks its own data (lib/dataAlerts) and tells the General Managers about new
// problems (migration 169). Scheduled in vercel.json after the ClickUp sync and the board snapshot;
// Vercel calls it with `Authorization: Bearer $CRON_SECRET`.
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const report = await runDataAlerts(createAdminClient() as any);
    return NextResponse.json({ ok: true, ...report });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Data alerts failed';
    console.error('[data-alerts]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
