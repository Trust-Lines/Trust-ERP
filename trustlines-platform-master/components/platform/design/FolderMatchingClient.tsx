'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Archive, ArchiveRestore, ArrowLeft, ExternalLink, Eye, EyeOff, FileText, Folder, FolderCheck, FolderX, Link2, Loader2, Search, Unlink } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { EmptyState } from '@/components/ui/empty-state';
import { InlineNotice } from '@/components/ui/inline-notice';
import { Select } from '@/components/ui/select';
import { formatDate } from '@/lib/formatDate';
import { formatBytes } from '@/components/platform/design/designShared';
import { FOLDER_STATE_LABEL, SERVICE_LINE_SHORT } from '@/lib/design/designProjects';
import { serverPathOf, type FolderState } from '@/lib/design/serverFolders';
import type { FolderCandidate } from '@/lib/design/folderMatch';

// Design → Folder matching (/design/folders): link projects to their Design-server folders by hand.

export interface MatchItem {
  key: string; projectId: string | null; projectNo: string; name: string | null; brand: string | null;
  folderPath: string | null; folderState: FolderState | null; serviceLine: string | null; linked: boolean; noFolder: boolean;
}
interface ProjectOption { id: string; projectNo: string; name: string | null; hasFolder: boolean }

const HEADING = 'text-[var(--color-secondary-700)] dark:text-ui-heading';
const BTN = `inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[6px] border border-solid border-ui-divider bg-ui-surface-elevated px-3 text-[12px] font-semibold no-underline hover:bg-ui-hover-bg disabled:cursor-default disabled:opacity-50 ${HEADING}`;
const PRIMARY = 'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[6px] border-0 bg-[var(--color-secondary-700)] px-3 text-[12px] font-semibold text-white hover:brightness-110 disabled:cursor-default disabled:opacity-50 dark:bg-primary-50 dark:text-primary-950';
const CARD = 'flex flex-col gap-3 rounded-[8px] border border-solid border-ui-divider bg-ui-surface p-4';

const serverPath = serverPathOf;
const lastSeg = (p: string) => p.split('/').filter(Boolean).pop() ?? p;
const parentOf = (p: string) => serverPath(p.split('/').slice(0, -1).join('/'));
const dropboxUrl = (p: string) => `https://www.dropbox.com/home${encodeURI(p)}`;

/** Where the page's APIs live: /api/design/folders (Design server) or /api/supply/folders (Supply). */
const ApiBase = createContext('/api/design/folders');

async function saveLink(base: string, projectId: string, body: { path?: string; none?: boolean; archive?: boolean }) {
  const res = await fetch(`${base}/link`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, ...body }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? 'Could not save');
}

export function FolderMatchingClient({ needs, orphans, linked, byNumber, archived, projects, notReady, scannedAt, apiBase = '/api/design/folders', place = 'design' }: {
  needs: (MatchItem & { candidates: FolderCandidate[] })[];
  /** Tabs left out (undefined) are not shown. */
  orphans?: MatchItem[]; linked: MatchItem[]; byNumber?: MatchItem[]; archived?: MatchItem[]; projects: ProjectOption[];
  notReady: string | null; scannedAt: string | null;
  apiBase?: string;
  /** design: Design server, opens /design/<key>; supply: Supply folders, opens /projects/<id>. */
  place?: 'design' | 'supply';
}) {
  const where = place === 'supply' ? 'Supply' : 'Design server';
  const openHref = (i: MatchItem) => (place === 'supply' ? `/projects/${i.projectId}` : `/design/${encodeURIComponent(i.key)}`);
  const openLabel = place === 'supply' ? 'Open project' : 'Open design';
  const router = useRouter();
  const [tab, setTab] = useState<'needs' | 'orphans' | 'linked' | 'number' | 'archive'>('needs');
  const [busy, setBusy] = useState<string | null>(null);

  async function act(id: string, projectId: string, body: { path?: string; none?: boolean; archive?: boolean }, done: string) {
    setBusy(id);
    try { await saveLink(apiBase, projectId, body); toast.success(done); router.refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(null); }
  }

  const tabs = [
    { key: 'needs' as const, label: 'Projects without a folder', n: needs.length },
    ...(orphans ? [{ key: 'orphans' as const, label: 'Folders without a project', n: orphans.length }] : []),
    { key: 'linked' as const, label: place === 'supply' ? 'Linked' : 'Linked by hand', n: linked.length },
    ...(byNumber ? [{ key: 'number' as const, label: 'Found by number', n: byNumber.length }] : []),
    ...(archived ? [{ key: 'archive' as const, label: 'Archive', n: archived.length }] : []),
  ];

  return (
    <ApiBase.Provider value={apiBase}>
    <div className="flex flex-col gap-[18px]">
      {notReady && <InlineNotice tone="info">{notReady}</InlineNotice>}
      {scannedAt && (
        <p className="m-0 text-[12px] text-ui-text-secondary">
          Folder list from the Dropbox scan of {formatDate(scannedAt)} (Dropbox Matching scans again). Previews read the folder live.
        </p>
      )}

      <div role="tablist" aria-label="Folder matching" className="flex flex-wrap gap-2 border-b border-ui-divider pb-3">
        {tabs.map(t => (
          <button
            key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={cn(
              'inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-[6px] border-0 px-4 text-[13px]', HEADING,
              tab === t.key ? 'bg-ui-selected-bg font-semibold' : 'bg-transparent font-medium hover:bg-ui-hover-bg',
            )}
          >
            {t.label}<span className="text-[12px] font-normal">{t.n}</span>
          </button>
        ))}
      </div>

      {tab === 'needs' && (
        needs.length === 0
          ? <EmptyState icon={<FolderCheck />} title="Every project has its folder" description="Nothing left to match." />
          : needs.map(n => (
            <div key={n.key} className={CARD}>
              <ItemHead item={n}>
                <button type="button" className={BTN} disabled={busy === n.key} onClick={() => act(n.key, n.projectId!, { none: true }, `${n.projectNo}: no folder`)}>
                  <FolderX size={14} aria-hidden /> No folder
                </button>
                {archived && <button type="button" className={BTN} disabled={busy === n.key} onClick={() => act(n.key, n.projectId!, { archive: true }, `${n.projectNo} moved to the Archive`)}>
                  <Archive size={14} aria-hidden /> Archive
                </button>}
              </ItemHead>
              {n.candidates.length > 0
                ? <div className="flex flex-col gap-2">
                    {n.candidates.map(c => (
                      <FolderRow key={c.path} path={c.path} tags={[c.label ?? (c.reason === 'number' ? 'Same number' : 'Similar address'), ...(c.oldLayout ? ['Old layout'] : [])]}>
                        <button type="button" className={PRIMARY} disabled={busy === n.key} onClick={() => act(n.key, n.projectId!, { path: c.path }, `${n.projectNo} linked`)}>
                          <Link2 size={14} aria-hidden /> Link
                        </button>
                      </FolderRow>
                    ))}
                  </div>
                : <p className="m-0 text-[13px] text-ui-text-secondary">No candidate found — search below, or mark No folder.</p>}
              <FolderSearch initial={n.projectNo.match(/\d{3,5}/)?.[0] ?? ''} onPick={path => act(n.key, n.projectId!, { path }, `${n.projectNo} linked`)} busy={busy === n.key} />
            </div>
          ))
      )}

      {tab === 'orphans' && orphans && (
        orphans.length === 0
          ? <EmptyState icon={<FolderCheck />} title="Every folder belongs to a project" />
          : orphans.map(o => <OrphanCard key={o.key} item={o} projects={projects} busy={busy === o.key} onLink={(pid, label) => act(o.key, pid, { path: o.folderPath! }, `${label} linked`)} />)
      )}

      {tab === 'linked' && (
        linked.length === 0
          ? <EmptyState icon={<Link2 />} title="Nothing linked by hand yet" />
          : linked.map(l => (
            <div key={l.key} className={CARD}>
              <ItemHead item={l}>
                <Link href={openHref(l)} className={BTN}>{openLabel}</Link>
                <button type="button" className={BTN} disabled={busy === l.key} onClick={() => act(l.key, l.projectId!, {}, place === 'supply' ? `${l.projectNo} unlinked` : `${l.projectNo}: back to the match by number`)}>
                  <Unlink size={14} aria-hidden /> Unlink
                </button>
              </ItemHead>
              {l.noFolder
                ? <p className="m-0 flex items-center gap-2 text-[13px] text-ui-text-secondary"><FolderX size={14} aria-hidden /> Marked: no folder on the {where}</p>
                : l.folderPath && <FolderRow path={l.folderPath} tags={[]} />}
            </div>
          ))
      )}

      {tab === 'archive' && archived && (
        archived.length === 0
          ? <EmptyState icon={<Archive />} title="The Archive is empty" description="Projects put aside with Archive are kept here." />
          : archived.map(x => (
            <div key={x.key} className={CARD}>
              <ItemHead item={x}>
                <button type="button" className={BTN} disabled={busy === x.key} onClick={() => act(x.key, x.projectId!, { archive: false }, `${x.projectNo} back from the Archive`)}>
                  <ArchiveRestore size={14} aria-hidden /> Restore
                </button>
              </ItemHead>
              {x.folderPath && <FolderRow path={x.folderPath} tags={[]} />}
            </div>
          ))
      )}

      {tab === 'number' && byNumber && (
        byNumber.length === 0
          ? <EmptyState icon={<Folder />} title="No project matched by number" />
          : byNumber.map(b => <ByNumberCard key={b.key} item={b} busy={busy === b.key} onPick={path => act(b.key, b.projectId!, { path }, `${b.projectNo} linked`)} />)
      )}
    </div>
    </ApiBase.Provider>
  );
}

function ItemHead({ item, children }: { item: MatchItem; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex h-8 shrink-0 items-center rounded-[4px] bg-[var(--color-secondary-700)] px-3 text-[15px] font-medium text-white dark:bg-primary-50 dark:text-primary-950">{item.projectNo}</span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className={cn('truncate text-[14px] font-semibold', HEADING)}>{item.brand ?? item.name ?? '—'}</span>
          {item.brand && item.name && <span className="truncate text-[12px] text-ui-text-secondary">{item.name}</span>}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** One Design-server folder: name, where it sits, Preview (live, read-only) and actions. */
function FolderRow({ path, tags, children }: { path: string; tags: string[]; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-[6px] border border-solid border-ui-divider bg-ui-page-bg">
      <div className="flex flex-wrap items-center gap-3 px-3 py-2">
        <Folder size={16} aria-hidden className="shrink-0 text-ui-text-secondary" />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-[13px] font-semibold text-ui-body" title={serverPath(path)}>{lastSeg(path)}</span>
          <span className="truncate text-[11px] text-ui-text-secondary" title={parentOf(path)}>{parentOf(path)}</span>
        </span>
        {tags.map(t => (
          <span key={t} className="inline-flex h-5 shrink-0 items-center rounded-[4px] bg-ui-selected-bg px-2 text-[11px] font-medium text-ui-body">{t}</span>
        ))}
        <button type="button" className={BTN} onClick={() => setOpen(o => !o)} aria-expanded={open}>
          {open ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />} {open ? 'Hide' : 'Preview'}
        </button>
        <a href={dropboxUrl(path)} target="_blank" rel="noreferrer" className={BTN}><ExternalLink size={14} aria-hidden /> Dropbox</a>
        {children}
      </div>
      {open && <FolderPreview root={path} />}
    </div>
  );
}

interface Entry { name: string; path: string; tag: 'file' | 'folder'; size: number | null; modified: string | null }

/** What is inside a folder, read live from Dropbox; sub-folders open in place. */
function FolderPreview({ root }: { root: string }) {
  const base = useContext(ApiBase);
  const [path, setPath] = useState(root);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setEntries(null); setError(null);
    fetch(`${base}/browse?path=${encodeURIComponent(path)}`)
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? 'Could not read the folder'); return j.entries as Entry[]; })
      .then(e => { if (!cancelled) setEntries(e); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not read the folder'); });
    return () => { cancelled = true; };
  }, [path, base]);
  return (
    <div className="border-t border-solid border-ui-divider px-3 py-2">
      {path !== root && (
        <button type="button" onClick={() => setPath(path.split('/').slice(0, -1).join('/'))} className="mb-1 inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[12px] font-medium text-ui-body hover:underline">
          <ArrowLeft size={12} aria-hidden /> {path.slice(root.length + 1)}
        </button>
      )}
      {error ? <p className="m-0 py-1 text-[12px] text-error-normal">{error}</p>
        : !entries ? <p className="m-0 flex items-center gap-2 py-1 text-[12px] text-ui-text-secondary"><Loader2 size={12} className="animate-spin" aria-hidden /> Reading…</p>
        : entries.length === 0 ? <p className="m-0 py-1 text-[12px] text-ui-text-secondary">Empty folder</p>
        : (
          <ul className="m-0 grid list-none gap-0.5 p-0 sm:grid-cols-2">
            {entries.map(e => (
              <li key={e.path}>
                {e.tag === 'folder'
                  ? <button type="button" onClick={() => setPath(e.path)} className="flex w-full cursor-pointer items-center gap-2 rounded-[4px] border-0 bg-transparent px-1.5 py-1 text-left text-[12px] font-medium text-ui-body hover:bg-ui-hover-bg"><Folder size={13} aria-hidden className="shrink-0 text-ui-text-secondary" /><span className="truncate">{e.name}</span></button>
                  : <span className="flex items-center gap-2 px-1.5 py-1 text-[12px] text-ui-body"><FileText size={13} aria-hidden className="shrink-0 text-ui-text-secondary" /><span className="min-w-0 flex-1 truncate">{e.name}</span><span className="shrink-0 text-[11px] text-ui-text-secondary">{formatBytes(e.size)}</span></span>}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

/** Search the Design server's folder names (both layouts) and pick one. */
function FolderSearch({ initial, onPick, busy }: { initial: string; onPick: (path: string) => void; busy: boolean }) {
  const base = useContext(ApiBase);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  async function run(text: string) {
    if (text.trim().length < 2) return;
    setLoading(true);
    try {
      const r = await fetch(`${base}/search?q=${encodeURIComponent(text.trim())}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? 'Search failed');
      setResults(j.folders ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Search failed'); }
    finally { setLoading(false); }
  }
  return (
    <div className="flex flex-col gap-2">
      <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); void run(q); }}>
        <label className="relative inline-flex h-8 w-[340px] max-w-full items-center gap-2 rounded-[6px] border border-ui-input-border bg-ui-input-bg px-2.5">
          <Search size={14} aria-hidden className="shrink-0 text-ui-text-secondary" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={initial ? `Search the server, e.g. ${initial} or a street` : 'Search the server — number, street, town'}
            aria-label="Search the Design server" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] text-ui-body outline-none placeholder:text-ui-text-secondary" />
        </label>
        <button type="submit" className={BTN} disabled={loading || q.trim().length < 2}>{loading ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Search size={14} aria-hidden />} Search</button>
      </form>
      {results && (results.length === 0
        ? <p className="m-0 text-[12px] text-ui-text-secondary">No folder with “{q}” in its name.</p>
        : results.map(p => (
          <FolderRow key={p} path={p} tags={/projects to orgnaize/i.test(p) ? ['Old layout'] : []}>
            <button type="button" className={PRIMARY} disabled={busy} onClick={() => onPick(p)}><Link2 size={14} aria-hidden /> Link</button>
          </FolderRow>
        )))}
    </div>
  );
}

function OrphanCard({ item, projects, busy, onLink }: { item: MatchItem; projects: ProjectOption[]; busy: boolean; onLink: (projectId: string, label: string) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const options = [...projects].sort((a, b) => Number(a.hasFolder) - Number(b.hasFolder) || a.projectNo.localeCompare(b.projectNo, undefined, { numeric: true }))
    .map(p => ({ value: p.id, label: `${p.projectNo}${p.name ? ` — ${p.name}` : ''}${p.hasFolder ? ' (has a folder)' : ''}` }));
  const chosen = projects.find(p => p.id === pick);
  return (
    <div className={CARD}>
      <FolderRow path={item.folderPath!} tags={[item.serviceLine ? SERVICE_LINE_SHORT[item.serviceLine] : '', item.folderState ? FOLDER_STATE_LABEL[item.folderState] : ''].filter(Boolean)}>
        <Select aria-label="Project" value={pick} onValueChange={setPick} placeholder="Belongs to project…" options={options} className="h-8 w-[260px] text-[12px]" />
        <button type="button" className={PRIMARY} disabled={busy || !pick} onClick={() => chosen && onLink(chosen.id, chosen.projectNo)}>
          <Link2 size={14} aria-hidden /> Link
        </button>
      </FolderRow>
    </div>
  );
}

function ByNumberCard({ item, busy, onPick }: { item: MatchItem; busy: boolean; onPick: (path: string) => void }) {
  const [changing, setChanging] = useState(false);
  return (
    <div className={CARD}>
      <ItemHead item={item}>
        <Link href={`/design/${encodeURIComponent(item.key)}`} className={BTN}>Open design</Link>
        <button type="button" className={BTN} onClick={() => setChanging(c => !c)}>{changing ? 'Cancel' : 'Wrong folder?'}</button>
      </ItemHead>
      {item.folderPath && <FolderRow path={item.folderPath} tags={['Same number']} />}
      {changing && <FolderSearch initial={item.projectNo.match(/\d{3,5}/)?.[0] ?? ''} onPick={onPick} busy={busy} />}
    </div>
  );
}
