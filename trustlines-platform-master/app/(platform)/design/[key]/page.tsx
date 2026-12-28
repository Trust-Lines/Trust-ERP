import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { pageAllowed } from '@/lib/permissions/catalog';
import { getRolePermissions } from '@/lib/permissions/server';
import { DESIGN_EDIT_KEY } from '@/lib/design/projectsApi';
import { loadDesignRows } from '@/lib/design/loadDesignRows';
import { DESIGN_APPROVALS } from '@/lib/design/approvals';
import { DesignProjectPageClient } from '@/components/platform/design/DesignProjectPageClient';

// Design → Projects → one design: its page, laid out like the Supply project page, with the
// design's folders on the Design server (\\Trust-Supply\Design) as its tabs.
export default async function DesignProjectPage({ params }: { params: Promise<{ key: string }> }) {
  await requirePage('page.design');
  const { key } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (profile as { role: string } | null)?.role ?? '';
  const [perms, { rows, notReady }, peopleRes] = await Promise.all([
    getRolePermissions(admin, role),
    loadDesignRows(admin),
    admin.from('profiles').select('id, full_name').eq('is_active', true).order('full_name'),
  ]);
  const row = rows.find(r => r.key === decodeURIComponent(key));
  if (!row) notFound();

  return (
    <div className="main-inner">
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-2 text-[14px] leading-[1.4]">
        <Link href="/design" className="text-ui-text-secondary no-underline hover:underline">Design</Link>
        <ChevronRight aria-hidden className="size-3 text-ui-text-secondary" />
        <Link href="/design" className="text-ui-text-secondary no-underline hover:underline">Projects</Link>
        <ChevronRight aria-hidden className="size-3 text-ui-text-secondary" />
        <span aria-current="page" className="text-ui-body">#{row.projectNo}</span>
      </nav>
      <Link href="/design" className="mb-5 inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-solid border-[var(--color-secondary-700)] px-3 text-[13px] font-medium text-[var(--color-secondary-700)] no-underline hover:bg-ui-hover-bg dark:border-ui-heading dark:text-ui-heading">
        <ArrowLeft size={14} aria-hidden /> Back
      </Link>
      <DesignProjectPageClient
        row={row}
        people={(peopleRes.data ?? []) as { id: string; full_name: string }[]}
        canEdit={pageAllowed(role, perms, DESIGN_EDIT_KEY) && !notReady}
        today={new Date().toISOString().slice(0, 10)}
        canApprove={Object.fromEntries(DESIGN_APPROVALS.map(a => [a.item, pageAllowed(role, perms, a.perm)]))}
      />
    </div>
  );
}
