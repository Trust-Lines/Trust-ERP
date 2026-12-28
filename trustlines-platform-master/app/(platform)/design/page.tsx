import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { pageAllowed } from '@/lib/permissions/catalog';
import { getRolePermissions } from '@/lib/permissions/server';
import { addressFromName, brandFromDropboxPath } from '@/lib/projects/listInfo';
import { mergeDesignRows, type DesignRecord, type SystemProject } from '@/lib/design/designProjects';
import { DESIGN_EDIT_KEY, DESIGN_PROJECT_COLS, DESIGN_PROJECTS_NOT_READY, tableMissing } from '@/lib/design/projectsApi';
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

  const [projectsRes, designsRes, peopleRes] = await Promise.all([
    admin.from('projects')
      .select('id, code, name, region, site_location, customer_id, dropbox_root_path, categories, created_at')
      .neq('is_archived', true).is('deleted_at', null),
    admin.from('design_projects').select(DESIGN_PROJECT_COLS).is('deleted_at', null).limit(5000),
    admin.from('profiles').select('id, full_name').eq('is_active', true).order('full_name'),
  ]);

  type ProjectRow = {
    id: string; code: string; name: string; region: string | null; site_location: string | null;
    customer_id: string | null; dropbox_root_path: string | null; categories: string[] | null; created_at: string | null;
  };
  const projectRows = (projectsRes.data ?? []) as ProjectRow[];
  const customerIds = [...new Set(projectRows.map(p => p.customer_id).filter(Boolean))] as string[];
  const { data: customers } = customerIds.length
    ? await admin.from('customers').select('id, name').in('id', customerIds)
    : { data: [] };
  const customerName = new Map(((customers ?? []) as { id: string; name: string }[]).map(c => [c.id, c.name]));

  const projects: SystemProject[] = projectRows.map(p => ({
    id: p.id, code: p.code, name: p.name, region: p.region,
    brand: (p.customer_id && customerName.get(p.customer_id)) || brandFromDropboxPath(p.dropbox_root_path),
    address: p.site_location || addressFromName(p.name, p.code),
    categories: p.categories ?? [], created_at: p.created_at,
  }));

  const notReady = designsRes.error && tableMissing(designsRes.error) ? DESIGN_PROJECTS_NOT_READY : null;
  if (designsRes.error && !notReady) console.error('[design] design_projects:', designsRes.error.message);
  const designs = (designsRes.error ? [] : designsRes.data ?? []) as DesignRecord[];
  const rows = mergeDesignRows(projects, designs);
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
          Every project&apos;s design — from the first request to the closed deal.
        </p>
      </div>
      <DesignProjectsTable
        rows={rows} people={people} canEdit={canEdit && !notReady} notReady={notReady}
        today={new Date().toISOString().slice(0, 10)}
      />
    </div>
  );
}
