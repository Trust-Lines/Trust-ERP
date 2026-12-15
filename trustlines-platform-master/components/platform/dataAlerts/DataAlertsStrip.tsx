import { createAdminClient } from '@/lib/supabase/admin';
import { DataAlertsStripView } from './DataAlertsStripView';

// Dashboard strip (General Manager / Ops Manager): the open data alerts, live. Reads only;
// nothing shows before migration 169.
export async function DataAlertsStrip() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const [alerts, runs] = await Promise.all([
    admin.from('data_alerts').select('id, severity, title')
      .is('resolved_at', null).is('dismissed_at', null)
      .order('last_seen_at', { ascending: false }).limit(200),
    admin.from('data_alert_runs').select('ran_at, error').order('ran_at', { ascending: false }).limit(1),
  ]);
  if (alerts.error) return null;
  const rows = (alerts.data ?? []) as { id: string; severity: 'high' | 'medium'; title: string }[];
  const last = runs.error ? null : ((runs.data ?? [])[0] as { ran_at: string; error: string | null } | undefined) ?? null;
  return (
    <DataAlertsStripView
      high={rows.filter(r => r.severity === 'high').length}
      medium={rows.filter(r => r.severity === 'medium').length}
      top={[...rows].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1)).slice(0, 3)}
      lastRunAt={last?.ran_at ?? null}
      lastRunFailed={!!last?.error}
    />
  );
}
