import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { pageAllowed } from '@/lib/permissions/catalog';
import { getRolePermissions } from '@/lib/permissions/server';
import { DESIGN_EDIT_KEY } from '@/lib/design/projectsApi';
import { loadDesignRows } from '@/lib/design/loadDesignRows';
import { DesignProjectsTable } from '@/components/platform/design/DesignProjectsTable';

// Design → Projects. User, 2026-12-28: "design kısmı da supply gibi olmalı, her projenin illaki bir
// tasarımı vardır" — the Supply project list, for design: every project in the system plus the
// designs that started before the deal closed, by number, with the ClickUp Design list's stages.
export default async function DesignProjectsPage({ searchParams }: { searchParams: Promise<{ job?: string; scope?: string }> }) {
  await requirePage('page.design');
  // The Sales Design jobs workspace moved to /design/jobs; old links (notifications, CRM) still land here.
  const sp = await searchParams;
  if (sp.job || sp.scope) {
    const q = new URLSearchParams();
    if (sp.job) q.set('job', sp.job);
    if (sp.scope) q.set('scope', sp.scope);
    redirect(`/design/jobs?${q}`);
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (profile as { role: string } | null)?.role ?? '';
  const canEdit = pageAllowed(role, await getRolePermissions(admin, role), DESIGN_EDIT_KEY);

  const [{ rows, notReady, scannedAt }, peopleRes] = await Promise.all([
    loadDesignRows(admin),
    admin.from('profiles').select('id, full_name').eq('is_active', true).order('full_name'),
  ]);
  const people = (peopleRes.data ?? []) as { id: string; full_name: string }[];

  return (
    <div className="main-inner">
      <nav aria-label="Breadcrumb" className="mb-[18px] flex items-center gap-2 text-[14px] leading-[1.4]">
        <Link href="/design" className="text-ui-text-secondary no-underline hover:underline">Design</Link>
        <ChevronRight aria-hidden className="size-3 text-ui-text-secondary" />
        <Link href="/design" aria-current="page" className="text-ui-body no-underline hover:underline">Projects</Link>
      </nav>
      <div className="mb-[18px] flex flex-col gap-[6px]">
        <h1 className="m-0 text-[30px] font-semibold leading-normal text-[var(--color-secondary-700)] dark:text-ui-heading">Projects</h1>
        <p className="m-0 text-[14px] leading-[1.4] text-ui-text-secondary">
          Every design on the Design server and every project in the system — from the first request to the closed deal.
        </p>
      </div>
      <DesignProjectsTable
        rows={rows} people={people} canEdit={canEdit && !notReady} notReady={notReady}
        today={new Date().toISOString().slice(0, 10)} scannedAt={scannedAt}
      />
    </div>
  );
}
