import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { MARKETING_MANAGE_ROLES, MARKETING_WRITE_ROLES } from '@/lib/marketing/roles';
import {
  WebsiteHubClient, type HubTab, type WebPostRow, type WebProjectRow,
} from '@/components/platform/website/WebsiteHubClient';
import { BLOG_PAGE_DEFAULTS, PROJECTS_PAGE_DEFAULTS, WEBSITE_URL } from '@/lib/web-cms/config';
import type { WebLeadRow } from '@/components/platform/website/WebLeadsClient';
import type { WorkTypeRow } from '@/lib/web-cms/workTypes';
import { loadAccessCodes } from '@/lib/web-cms/accessCodes';
import { imageKitConfigured } from '@/lib/web-cms/imagekit';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const TABS: HubTab[] = ['projects', 'access_codes', 'blog', 'leads', 'work_types', 'projects_header', 'blog_header'];

export default async function WebsiteCmsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requirePage('page.marketing_website');
  const { tab } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: profile } = await admin.from('profiles').select('role').eq('id', user!.id).single();
  const canEdit = MARKETING_WRITE_ROLES.includes(profile?.role ?? '');

  const [projects, posts, leads, workTypes, settings, accessCodes] = await Promise.all([
    admin.from('web_projects')
      .select('*') // small rows; naming is_private would break the list where migration 193 is not applied
      .order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
    admin.from('web_posts')
      .select('id, slug, title, category, author, cover_image_url, published_at, is_published')
      .order('published_at', { ascending: false }),
    admin.from('web_leads').select('*').order('created_at', { ascending: false }).limit(500),
    admin.from('web_work_types').select('id, slug, label, icon_url, sort_order, is_active')
      .order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
    admin.from('web_settings').select('key, value').in('key', ['projects_page', 'blog_page']),
    loadAccessCodes(admin),
  ]);
  const setting = (key: string) => (settings.data ?? []).find((r: { key: string }) => r.key === key)?.value ?? {};

  return (
    <div style={{ padding: 32 }}>
      <WebsiteHubClient
        projects={(projects.data ?? []) as WebProjectRow[]}
        posts={(posts.data ?? []) as WebPostRow[]}
        leads={(leads.data ?? []) as WebLeadRow[]}
        projectsPage={{ ...PROJECTS_PAGE_DEFAULTS, ...setting('projects_page') }}
        blogPage={{ ...BLOG_PAGE_DEFAULTS, ...setting('blog_page') }}
        canEdit={canEdit}
        accessCodes={accessCodes}
        canManageAccess={MARKETING_MANAGE_ROLES.includes(profile?.role ?? '')}
        siteUrl={WEBSITE_URL}
        imageKitReady={imageKitConfigured()}
        projectsError={!!projects.error || !!settings.error}
        blogError={!!posts.error}
        leadsError={!!leads.error}
        workTypes={(workTypes.data ?? []) as WorkTypeRow[]}
        workTypesError={!!workTypes.error}
        initialTab={TABS.includes(tab as HubTab) ? (tab as HubTab) : 'projects'}
      />
    </div>
  );
}
