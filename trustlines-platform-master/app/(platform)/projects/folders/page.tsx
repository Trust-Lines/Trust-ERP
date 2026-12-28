import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { PROJECTS_FALLBACK_ROOTS } from '@/lib/dropbox/folderScan';
import { loadSupplyMatching, SUPPLY_FOLDERS_KEY } from '@/lib/supply/folders';
import { FolderMatchingClient, type MatchItem } from '@/components/platform/design/FolderMatchingClient';

// Operations → Folder matching (Supply). GM, 2026-12-28: link the sure ones, leave the rest — and
// the doubtful ones — here for the GM to link by hand. Same screen as Design → Folder matching.
export default async function SupplyFolderMatchingPage() {
  await requirePage(SUPPLY_FOLDERS_KEY);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { rows, scannedAt } = await loadSupplyMatching(admin);
  const fallback = PROJECTS_FALLBACK_ROOTS.map(r => r.toLowerCase());
  const isOld = (p: string) => fallback.some(r => p.toLowerCase().startsWith(r + '/'));

  const item = (r: (typeof rows)[number]): MatchItem => ({
    key: r.id, projectId: r.id, projectNo: r.code, name: r.name, brand: null,
    folderPath: r.state === 'linked' ? r.path : null, folderState: null, serviceLine: null, linked: r.state === 'linked', noFolder: r.state === 'no_folder',
  });
  const needs = rows.filter(r => r.state === 'needs').map(r => ({
    ...item(r),
    candidates: r.candidates.map(c => ({ path: c.path, reason: 'number' as const, oldLayout: isOld(c.path), label: `Score ${c.score}` })),
  }));
  const linked = rows.filter(r => r.state !== 'needs').map(item);
  const projects = rows.map(r => ({ id: r.id, projectNo: r.code, name: r.name, hasFolder: r.state === 'linked' }));

  return (
    <div className="main-inner">
      <nav aria-label="Breadcrumb" className="mb-[18px] flex items-center gap-2 text-[14px] leading-[1.4]">
        <Link href="/projects" className="text-ui-text-secondary no-underline hover:underline">Projects</Link>
        <ChevronRight aria-hidden className="size-3 text-ui-text-secondary" />
        <span aria-current="page" className="text-ui-body">Folder matching</span>
      </nav>
      <div className="mb-[18px] flex flex-col gap-[6px]">
        <h1 className="m-0 text-[30px] font-semibold leading-normal text-[var(--color-secondary-700)] dark:text-ui-heading">Folder matching · Supply</h1>
        <p className="m-0 text-[14px] leading-[1.4] text-ui-text-secondary">
          Tie every project to its Supply folder (Supply/D-Projects in the team Dropbox). The project&apos;s Files tab, document sync and signatures use this folder. Nothing in Dropbox is moved or renamed — only the link is kept.
        </p>
      </div>
      <FolderMatchingClient
        needs={needs} linked={linked} projects={projects} notReady={null} scannedAt={scannedAt}
        apiBase="/api/supply/folders" place="supply"
      />
    </div>
  );
}
