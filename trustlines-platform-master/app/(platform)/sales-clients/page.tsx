import { requirePage, allowedPages } from '@/lib/permissions/requirePage';
import { createAdminClient } from '@/lib/supabase/admin';
import { loadClientsHub, type HubPayload } from '@/lib/sales/clientsHubServer';
import { ClientsHub } from '@/components/platform/sales/ClientsHub';
import { ErrorState } from '@/components/ui/feedback-states';

export const dynamic = 'force-dynamic';

// Sales → Clients & Leads (GM 31/12/2026): one page, tabs Clients / Leads / Opportunities /
// Potentials / Brands with shared filters. Read-only over the live CRM data for now; the brand
// master table and the merge screen come next (memory customers-brands-plan).
export default async function SalesClientsPage() {
  await requirePage('page.sales_clients');
  const allowed = await allowedPages(['view.sales_deal_values', 'page.marketing_contacts', 'page.leads', 'edit.crm_fix']);

  let data: HubPayload | null = null;
  let error: string | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data = await loadClientsHub(createAdminClient() as any, { canSeeValues: allowed.has('view.sales_deal_values'), canFix: allowed.has('edit.crm_fix') });
  } catch (e) {
    error = e instanceof Error ? e.message : 'Could not load the clients.';
  }

  return (
    <div style={{ padding: '24px 32px' }}>
      {error || !data
        ? <ErrorState title="Clients & Leads could not load" description={error ?? undefined} />
        : <ClientsHub data={data} canOpenContact={allowed.has('page.marketing_contacts')} />}
    </div>
  );
}
