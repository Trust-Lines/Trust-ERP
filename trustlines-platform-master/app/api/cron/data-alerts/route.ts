import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runDataAlertsLogged } from '@/lib/dataAlerts/trigger';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Every 15 minutes (migration 170; was daily): the system checks its own data (lib/dataAlerts) and tells the General Managers about new
// problems (migration 169). Scheduled in vercel.json after the ClickUp sync and the board snapshot;
// Vercel calls it with `Authorization: Bearer $CRON_SECRET`.
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    // The Trust System can't tell us about its changes, so it is checked on this timer.
    const r = await runDataAlertsLogged(createAdminClient() as any, 'schedule');
    if (r.error) return NextResponse.json({ error: r.error }, { status: 500 });
    return NextResponse.json({ ok: true, ran: r.ran });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Data alerts failed';
    console.error('[data-alerts]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
