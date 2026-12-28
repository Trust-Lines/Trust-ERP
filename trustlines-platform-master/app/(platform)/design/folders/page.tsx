import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { DESIGN_FALLBACK_ROOTS } from '@/lib/dropbox/folderScan';
import { loadDesignIndexPaths, loadDesignRows } from '@/lib/design/loadDesignRows';
import { folderCandidates, isCandidateFolder } from '@/lib/design/folderMatch';
import { FolderMatchingClient, type MatchItem } from '@/components/platform/design/FolderMatchingClient';

// Design → Folder matching. User, 2026-12-28: "design sayfasında bir yere koy, klasör eşitleme, GM
// olarak eşitleyebileyim, Dropbox'ta adayı göstersin". Projects the number alone did not tie to a
// Design-server folder (with candidates), folders with no project, and the links made by hand.
export default async function FolderMatchingPage() {
  await requirePage('page.design_folders');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const [{ rows, notReady, scannedAt }, paths] = await Promise.all([loadDesignRows(admin), loadDesignIndexPaths(admin)]);
  const fallback = DESIGN_FALLBACK_ROOTS.map(r => r.toLowerCase());
  const isOld = (p: string) => fallback.some(r => p.toLowerCase().startsWith(r + '/'));
  const offered = paths.filter(isCandidateFolder);

  const item = (r: (typeof rows)[number]): MatchItem => ({
    key: r.key, projectId: r.projectId, projectNo: r.projectNo, name: r.name, brand: r.brand,
    folderPath: r.folderPath, folderState: r.folderState, serviceLine: r.serviceLine, linked: r.folderLinked, noFolder: r.noFolder,
  });
  const archived = rows.filter(r => r.projectId && r.archived).map(item);
  const needs = rows.filter(r => r.projectId && !r.archived && !r.folderPath && !r.noFolder)
    .map(r => ({ ...item(r), candidates: folderCandidates(r, offered, isOld) }));
  const orphans = rows.filter(r => !r.projectId && r.folderPath).map(item);
  const linked = rows.filter(r => r.projectId && !r.archived && (r.folderLinked || r.noFolder)).map(item);
  const byNumber = rows.filter(r => r.projectId && !r.archived && r.folderPath && !r.folderLinked).map(item);
  const projects = rows.filter(r => r.projectId).map(r => ({ id: r.projectId!, projectNo: r.projectNo, name: r.name, hasFolder: !!r.folderPath }));

  return (
    <div className="main-inner">
      <nav aria-label="Breadcrumb" className="mb-[18px] flex items-center gap-2 text-[14px] leading-[1.4]">
        <Link href="/design" className="text-ui-text-secondary no-underline hover:underline">Design</Link>
        <ChevronRight aria-hidden className="size-3 text-ui-text-secondary" />
        <span aria-current="page" className="text-ui-body">Folder matching</span>
      </nav>
      <div className="mb-[18px] flex flex-col gap-[6px]">
        <h1 className="m-0 text-[30px] font-semibold leading-normal text-[var(--color-secondary-700)] dark:text-ui-heading">Folder matching</h1>
        <p className="m-0 text-[14px] leading-[1.4] text-ui-text-secondary">
          Tie every project to its folder on the Design server (\\Trust-Supply\Design). Nothing on the server is moved or renamed — only the link is kept.
        </p>
      </div>
      <FolderMatchingClient
        needs={needs} orphans={orphans} linked={linked} byNumber={byNumber} archived={archived} projects={projects}
        notReady={notReady} scannedAt={scannedAt}
      />
    </div>
  );
}
