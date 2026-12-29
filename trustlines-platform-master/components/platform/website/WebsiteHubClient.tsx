'use client';

import { PageCrumbs } from '@/components/platform/shared/PageCrumbs';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Plus, Pencil, SquareArrowOutUpRight, Eye, EyeOff, AlertTriangle, Image as ImageIcon, Newspaper, Lock } from 'lucide-react';
import { BLOG_CATEGORIES, PROJECT_CATEGORIES, thumb, type ProjectsPageSettings } from '@/lib/web-cms/config';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/lib/utils';
import { PageHeaderForm } from './PageHeaderForm';
import { WebLeadsClient, type WebLeadRow } from './WebLeadsClient';
import { CategoryViews } from './CategoryViews';
import { RegionSelect } from './RegionSelect';
import { AccessCodesClient } from './AccessCodesClient';
import { Badge } from '@/components/ui/badge';
import type { AccessCodeRow } from '@/lib/web-cms/accessCodes';
import { WorkTypesClient } from './WorkTypesClient';
import type { WorkTypeRow } from '@/lib/web-cms/workTypes';
import { HEADING } from '@/components/platform/shared/panelStyles';

export interface WebProjectRow {
  id: string; slug: string; title: string; category: string; location: string;
  project_type: string | null; year_built: number | null; cover_image_url: string;
  is_published: boolean; sort_order: number; updated_at: string;
  /** Missing where migration 193 is not applied. */
  is_private?: boolean;
  /** Private projects only; missing where migration 194 is not applied. */
  region?: string | null;
}
export interface WebPostRow {
  id: string; slug: string; title: string; category: string; author: string;
  cover_image_url: string; published_at: string; is_published: boolean;
}

export type HubTab = 'projects' | 'access_codes' | 'blog' | 'leads' | 'work_types' | 'projects_header' | 'blog_header';

interface Props {
  projects: WebProjectRow[];
  posts: WebPostRow[];
  leads: WebLeadRow[];
  projectsPage: ProjectsPageSettings;
  blogPage: ProjectsPageSettings;
  canEdit: boolean;
  /** null = could not be read (migration 193 not applied). */
  accessCodes: AccessCodeRow[] | null;
  canManageAccess: boolean;
  siteUrl: string;
  imageKitReady: boolean;
  projectsError: boolean;
  blogError: boolean;
  leadsError: boolean;
  workTypes: WorkTypeRow[];
  workTypesError: boolean;
  initialTab: HubTab;
}

const projectCat = (v: string) => PROJECT_CATEGORIES.find(c => c.value === v)?.label ?? v;
const blogCat = (v: string) => BLOG_CATEGORIES.find(c => c.value === v)?.label ?? v;
const today = () => new Date().toISOString().slice(0, 10);
// "2023-06-09" → "6/9/2023", as on the design's blog cards. Split by hand so no timezone shifts the day.
const usDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${Number(m)}/${Number(d)}/${y}` : iso;
};

// Figma "Website (Store Maker) hub" (node 316:16157).
const BTN_PRIMARY = 'bg-[var(--color-secondary-700)] text-white dark:bg-primary-50 dark:text-primary-950';
const BTN_OUTLINE = 'inline-flex h-10 items-center justify-center rounded-[6px] border border-[var(--color-secondary-700)] bg-transparent px-3.5 text-[var(--color-secondary-700)] no-underline transition-colors hover:bg-ui-hover-bg dark:border-ui-heading dark:text-ui-heading';
// Status chip tones: Published = t9, Scheduled = t7 (amber), Draft = t0. Design uses the
// tone's foreground as the fill and its background as the label.
const STATUS_TONE = { published: 't9', scheduled: 't7', draft: 't0' } as const;

function StatusChip({ status }: { status: keyof typeof STATUS_TONE }) {
  const tone = STATUS_TONE[status];
  return (
    <span
      className="inline-flex h-7 shrink-0 items-center rounded-[6px] px-6 text-[13px] font-semibold capitalize"
      style={{ background: `var(--status-${tone}-fg)`, color: `var(--status-${tone}-bg)` }}
    >
      {status}
    </span>
  );
}

interface ContentCardProps {
  title: string; meta: string; coverUrl: string; status: keyof typeof STATUS_TONE;
  editHref: string; canEdit: boolean; isPublished: boolean; isPrivate?: boolean; liveUrl: string | null;
  onToggle: () => void;
  /** Extra control above the buttons. */
  children?: ReactNode;
}

function ContentCard({ title, meta, coverUrl, status, editHref, canEdit, isPublished, isPrivate, liveUrl, onToggle, children }: ContentCardProps) {
  return (
    <div className={cn('flex flex-col overflow-hidden rounded-[8px] border border-ui-divider bg-ui-page-bg', !isPublished && 'opacity-80')}>
      <Link href={editHref} aria-label={`Open ${title}`} className="relative block h-[278px] border-b border-ui-divider bg-ui-surface">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {coverUrl && <img src={thumb(coverUrl, 800)} alt={title} loading="lazy" className="absolute inset-0 size-full object-cover" />}
        {isPrivate && <Badge tone="warning" size="lg" icon={<Lock aria-hidden />} className="absolute left-3 top-3 font-semibold">Private</Badge>}
      </Link>
      <div className="flex flex-1 flex-col gap-4 bg-ui-surface p-4">
        <div className="flex items-start gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-[3px] leading-[1.4]">
            {/* Figma 316:16935: long blog titles wrap to two lines instead of cutting off at one. */}
            <p className={cn('m-0 line-clamp-2 break-words text-[16px] font-semibold', HEADING)} title={title}>{title}</p>
            <p className="m-0 truncate text-[13px] tracking-[0.39px] text-ui-text-secondary">{meta}</p>
          </div>
          <StatusChip status={status} />
        </div>
        {children}
        <div className="flex items-start justify-between">
          <Link href={editHref} className={cn('inline-flex h-10 items-center gap-3 rounded-[6px] pl-3.5 pr-[21px] text-[13px] font-semibold no-underline transition-opacity hover:opacity-90', BTN_PRIMARY)}>
            <Pencil size={16} aria-hidden /> {canEdit ? 'Edit' : 'View'}
          </Link>
          <div className="flex items-center gap-2">
            {canEdit && (
              <button type="button" className={BTN_OUTLINE} onClick={onToggle} title={isPublished ? 'Hide from website' : 'Publish'} aria-label={isPublished ? 'Hide from website' : 'Publish'}>
                {isPublished ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            )}
            {liveUrl && (
              <a href={liveUrl} target="_blank" rel="noreferrer" className={BTN_OUTLINE} title="Open on website" aria-label="Open on website">
                <SquareArrowOutUpRight size={16} />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function NotReady({ what, migration }: { what: string; migration: string }) {
  return (
    <div className="rounded-[8px] border border-ui-divider bg-ui-page-bg">
      <EmptyState icon={<AlertTriangle />} title={`${what} isn't ready yet`} description={`${migration} needs to be applied.`} />
    </div>
  );
}

export function WebsiteHubClient({
  projects: initialProjects, posts: initialPosts, leads, workTypes, projectsPage, blogPage, canEdit, accessCodes, canManageAccess, siteUrl, imageKitReady,
  projectsError, blogError, leadsError, workTypesError, initialTab,
}: Props) {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [projects, setProjects] = useState(initialProjects);
  const [posts, setPosts] = useState(initialPosts);
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [codeCount, setCodeCount] = useState(accessCodes?.length ?? 0);
  const [postFilter, setPostFilter] = useState<string>('all');

  async function toggle(kind: 'projects' | 'posts', id: string, next: boolean) {
    const res = await fetch(`/api/web-cms/${kind}/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ is_published: next }),
    });
    const b = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(b.error ?? 'Could not update'); return; }
    if (kind === 'projects') setProjects(prev => prev.map(x => (x.id === id ? { ...x, is_published: next } : x)));
    else setPosts(prev => prev.map(x => (x.id === id ? { ...x, is_published: next } : x)));
    toast.success(next ? 'Published on the website' : 'Hidden from the website');
  }

  async function saveRegion(id: string, region: string | null) {
    const before = projects.find(p => p.id === id)?.region ?? null;
    const show = (r: string | null) => setProjects(prev => prev.map(x => (x.id === id ? { ...x, region: r } : x)));
    show(region);
    const res = await fetch(`/api/web-cms/projects/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ region }),
    }).catch(() => null);
    if (res?.ok) { toast.success('Region saved'); return; }
    show(before);
    const b = await res?.json().catch(() => null);
    toast.error(b?.error ?? 'Could not save the region');
  }

  const privateProjects = projects.filter(p => p.is_private);
  const shownProjects = projectFilter === 'private' ? privateProjects : projects.filter(p => projectFilter === 'all' || p.category === projectFilter);
  const shownPosts = posts.filter(p => postFilter === 'all' || p.category === postFilter);
  const projectViews = [
    { value: 'all', label: 'All', count: projects.length },
    ...PROJECT_CATEGORIES.map(c => ({ value: c.value as string, label: c.label as string, count: projects.filter(p => p.category === c.value).length })),
    ...(accessCodes ? [{ value: 'private', label: 'Private', count: privateProjects.length }] : []),
  ];
  const postViews = [
    { value: 'all', label: 'All', count: posts.length },
    ...BLOG_CATEGORIES.map(c => ({ value: c.value as string, label: c.label as string, count: posts.filter(p => p.category === c.value).length })),
  ];
  const newLeads = leads.filter(l => l.status === 'new').length;

  const tabs: { key: HubTab; label: string }[] = [
    { key: 'projects', label: `Projects (${projects.length})` },
    { key: 'access_codes', label: `Access codes${accessCodes ? ` (${codeCount})` : ''}` },
    { key: 'blog', label: `Blog & News (${posts.length})` },
    { key: 'leads', label: `Website Leads${newLeads > 0 ? ` (${newLeads} new)` : ''}` },
    { key: 'work_types', label: 'Work types' },
    { key: 'projects_header', label: 'Projects page header' },
    { key: 'blog_header', label: 'Blog page header' },
  ];

  const isList = tab === 'projects' || tab === 'blog';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-[18px]">
        {/* ── Page heading ── */}
        <div className="flex flex-col gap-[5px] leading-[1.35]">
          <PageCrumbs items={[{ label: 'Sales & Marketing', href: '/marketing' }, { label: 'Website', href: '/marketing/website' }]} />
          <h1 className={cn('m-0 text-[28px] font-semibold leading-[1.35]', HEADING)}>Website</h1>
          <p className="m-0 text-[13px] text-ui-body">
            Content for <a href={siteUrl} target="_blank" rel="noreferrer" className="text-inherit no-underline hover:underline">{siteUrl.replace(/^https?:\/\//, '')}</a>. Changes go live within a minute.
          </p>
        </div>

        {/* ── Saved views (underline tabs, 48px, 3px active border) ── */}
        <div role="tablist" aria-label="Website sections" className="flex h-12 items-stretch gap-8 overflow-x-auto border-b border-ui-divider">
          {tabs.map(t => {
            const active = tab === t.key;
            return (
              <button
                key={t.key} type="button" role="tab" aria-selected={active} onClick={() => setTab(t.key)}
                className={cn(
                  'flex shrink-0 items-center whitespace-nowrap border-0 border-b-[3px] border-solid bg-transparent px-0 text-[13px] leading-[1.4]',
                  active
                    ? 'border-[var(--color-secondary-700)] font-semibold text-[var(--color-secondary-700)] dark:border-ui-heading dark:text-ui-heading'
                    : 'border-transparent text-ui-text-secondary hover:text-ui-body',
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {!imageKitReady && canEdit && (
          <div className="flex items-center gap-2.5 rounded-[8px] border border-ui-divider bg-ui-surface px-4 py-3 text-[13px] text-ui-body">
            <AlertTriangle size={18} className="shrink-0 text-warning-normal" aria-hidden />
            <span>Image upload is off: set <code>IMAGEKIT_PUBLIC_KEY</code> and <code>IMAGEKIT_PRIVATE_KEY</code> on the server.</span>
          </div>
        )}

        {isList && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={cn('m-0 text-[20px] font-semibold leading-[1.35]', HEADING)}>{tab === 'projects' ? 'Projects' : 'Blog & News'}</h2>
            {canEdit && (
              <Link
                href={tab === 'projects' ? '/marketing/website/projects/new' : '/marketing/website/blog/new'}
                className="inline-flex h-10 items-center gap-3 rounded-[6px] bg-ui-btn-accent pl-[34px] pr-[41px] text-[13px] font-semibold text-ui-btn-accent-fg no-underline transition-opacity hover:opacity-90"
              >
                <Plus size={16} aria-hidden /> {tab === 'projects' ? 'New Project' : 'New Post'}
              </Link>
            )}
          </div>
        )}

        {tab === 'projects' && !projectsError && <CategoryViews options={projectViews} value={projectFilter} onChange={setProjectFilter} />}
        {tab === 'blog' && !blogError && <CategoryViews options={postViews} value={postFilter} onChange={setPostFilter} />}
      </div>

      {tab === 'projects' && (projectsError ? <NotReady what="Website CMS" migration="Migrations 118 and 119 (web_projects, web_settings)" /> : (
        shownProjects.length === 0 ? (
          <div className="rounded-[8px] border border-ui-divider bg-ui-page-bg">
            <EmptyState
              icon={<ImageIcon />}
              title={`No projects${projectFilter !== 'all' ? ' in this view' : ' yet'}`}
              description={canEdit ? 'Click "New Project" to add the first one.' : undefined}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-4 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
            {shownProjects.map(p => (
              <ContentCard
                key={p.id}
                title={p.title}
                meta={`${projectCat(p.category)} · ${p.location}${p.year_built ? ` · ${p.year_built}` : ''}`}
                coverUrl={p.cover_image_url}
                status={p.is_published ? 'published' : 'draft'}
                editHref={`/marketing/website/projects/${p.id}`}
                canEdit={canEdit}
                isPublished={p.is_published}
                isPrivate={p.is_private}
                liveUrl={p.is_published && !p.is_private ? `${siteUrl}/projects/${p.slug}` : null}
                onToggle={() => toggle('projects', p.id, !p.is_published)}
              >
                {p.is_private && p.region !== undefined && (
                  <RegionSelect label={`Region of ${p.title}`} value={p.region} disabled={!canManageAccess} onChange={r => saveRegion(p.id, r)} />
                )}
              </ContentCard>
            ))}
          </div>
        )
      ))}

      {tab === 'blog' && (blogError ? <NotReady what="Blog & News" migration="Migration 121 (web_posts)" /> : (
        shownPosts.length === 0 ? (
          <div className="rounded-[8px] border border-ui-divider bg-ui-page-bg">
            <EmptyState
              icon={<Newspaper />}
              title={`No posts${postFilter !== 'all' ? ' in this category' : ' yet'}`}
              description={canEdit ? 'Click "New Post" to write the first one.' : undefined}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-4 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
            {shownPosts.map(p => {
              const scheduled = p.is_published && p.published_at > today();
              return (
                <ContentCard
                  key={p.id}
                  title={p.title}
                  meta={`${blogCat(p.category)} · ${usDate(p.published_at)}${p.author ? ` · ${p.author}` : ''}`}
                  coverUrl={p.cover_image_url}
                  status={scheduled ? 'scheduled' : p.is_published ? 'published' : 'draft'}
                  editHref={`/marketing/website/blog/${p.id}`}
                  canEdit={canEdit}
                  isPublished={p.is_published}
                  liveUrl={p.is_published && !scheduled ? `${siteUrl}/blog/${p.slug}` : null}
                  onToggle={() => toggle('posts', p.id, !p.is_published)}
                />
              );
            })}
          </div>
        )
      ))}

      {/* Kept mounted so edits survive a tab switch. */}
      <div hidden={tab !== 'access_codes'}>
        {accessCodes ? (
          <AccessCodesClient initial={accessCodes} privateProjects={privateProjects} canManage={canManageAccess} onCountChange={setCodeCount} />
        ) : <NotReady what="Access codes" migration="Migration 193 (web_access_codes)" />}
      </div>

      {tab === 'work_types' && <WorkTypesClient initial={workTypes} canEdit={canEdit} siteUrl={siteUrl} loadError={workTypesError} />}

      {tab === 'leads' && <WebLeadsClient initial={leads} canEdit={canEdit} loadError={leadsError} />}

      {tab === 'projects_header' && (
        <PageHeaderForm settingsKey="projects_page" initial={projectsPage} canEdit={canEdit} folder="/store-maker/pages/projects-page" />
      )}
      {tab === 'blog_header' && (blogError ? <NotReady what="Blog & News" migration="Migration 121 (web_posts)" /> : (
        <PageHeaderForm settingsKey="blog_page" initial={blogPage} canEdit={canEdit} folder="/store-maker/pages/blog-page" />
      ))}
    </div>
  );
}
