// Live data alerts (migration 170): run the checks when their data changes, not only on a timer.
// Callers hand this to next/server's after(), so the user's request isn't slowed down. Two runs
// never start within a minute of each other (data_alert_runs); a burst of ClickUp events or card
// moves gives one run. Never throws.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { runDataAlerts } from './run';

const MIN_GAP_MS = 60_000;

export async function runDataAlertsLogged(admin: any, trigger: string, { throttle = true } = {}): Promise<{ ran: boolean; error?: string }> {
  try {
    if (throttle) {
      const { data, error } = await admin.from('data_alert_runs').select('ran_at').order('ran_at', { ascending: false }).limit(1);
      if (error) return { ran: false, error: 'Run migration 170_data_alerts_live.sql in Supabase first.' };
      const last = (data as { ran_at: string }[] | null)?.[0]?.ran_at;
      if (last && Date.now() - new Date(last).getTime() < MIN_GAP_MS) return { ran: false };
    }
    // Claim the slot first, so a second caller in the same second sees it and stays out.
    const { data: run } = await admin.from('data_alert_runs').insert({ trigger: trigger.slice(0, 60) }).select('id').maybeSingle();
    try {
      const r = await runDataAlerts(admin);
      if (run?.id) await admin.from('data_alert_runs').update({ found: r.found, opened: r.opened, resolved: r.resolved, skipped: r.skipped }).eq('id', run.id);
      return { ran: true };
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      if (run?.id) await admin.from('data_alert_runs').update({ error: message }).eq('id', run.id);
      return { ran: false, error: message };
    }
  } catch (e) {
    console.error('[data-alerts.trigger]', e instanceof Error ? e.message : e);
    return { ran: false, error: 'failed' };
  }
}
