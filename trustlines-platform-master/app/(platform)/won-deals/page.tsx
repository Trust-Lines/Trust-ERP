import { requirePage } from '@/lib/permissions/requirePage';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { createAdminClient } from '@/lib/supabase/admin';
import { loadWonDeals, type WonDealsData } from '@/lib/wonDeals/load';
import { WonDealsClient } from '@/components/platform/wonDeals/WonDealsClient';

export const dynamic = 'force-dynamic';

// T-Lines PM → Won deals — no project (migration 172): deals ClickUp closed as won that no system
// has a project for. Someone decides what each one is; the board follows the decision.
export default async function WonDealsPage() {
  await requirePage('page.won_deals');
  const canDecide = !(await requireApiPage('edit.won_deals')).deny;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  let data: WonDealsData | null = null;
  let loadError: string | null = null;
  try {
    data = await loadWonDeals(admin);
  } catch (e) {
    loadError = e instanceof Error ? e.message : 'Could not load the won deals.';
  }
  return <WonDealsClient data={data} loadError={loadError} canDecide={canDecide} />;
}
