import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { DataAlertsClient, type AlertRow } from '@/components/platform/dataAlerts/DataAlertsClient';

// Admin → Data Alerts (migration 169): what the daily data checks found. General Manager / Ops.
export default async function DataAlertsPage() {
  await requirePage('page.audit');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!['general_manager', 'ops_manager'].includes((me as { role?: string } | null)?.role ?? '')) redirect('/dashboard');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const { data, error } = await admin.from('data_alerts')
    .select('id, check_key, subject_key, severity, title, body, details, first_seen_at, last_seen_at, resolved_at, dismissed_at')
    .or(`resolved_at.is.null,resolved_at.gte.${since}`)
    .order('last_seen_at', { ascending: false })
    .limit(500);

  return (
    <DataAlertsClient
      alerts={(data ?? []) as AlertRow[]}
      loadError={error ? (/data_alerts/.test(error.message) ? 'Run migration 169_data_alerts.sql in Supabase first.' : 'Could not load the alerts.') : null}
    />
  );
}
