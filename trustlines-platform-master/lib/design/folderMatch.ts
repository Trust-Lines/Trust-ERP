// Design → Folder matching: candidate Design-server folders for a project the number alone did not
// find. Pure — the page passes in the scanned folder paths (dropbox_folder_index).

export interface FolderCandidate { path: string; reason: 'number' | 'address'; oldLayout: boolean; /** Tag shown instead of the reason (Supply: the match score). */ label?: string }

const INNER = /\/\d-(plan layout|estimate|design proposal|dimension plan|matterport|images & videos|branding requirements|equipment)(\/|$)/i;
const STOP = new Set(['road', 'street', 'drive', 'avenue', 'highway', 'store', 'projects', 'project', 'under', 'working', 'individiuals',
  'clients', 'lines', 'design', 'build', 'maker', 'premium', 'fitout', 'waiting', 'from', 'leads', 'space', 'organise', 'copy', 'remodel']);

/** Folders worth offering: not a project's inner folders (1-Plan Layout …) or anything inside them. */
export const isCandidateFolder = (path: string) => !INNER.test(path);

export function addressWords(s: string): Set<string> {
  return new Set((s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(w => !STOP.has(w)));
}

/** "STSE 330-EXT" → "330"; "STSE O-3" → null (no real number to search). */
export function projectDigits(no: string): string | null {
  return no.match(/\d{3,5}/)?.[0] ?? null;
}

/**
 * Folders whose name carries the project's number (as a whole number), then folders sharing two or
 * more address words with the project — best first, at most `limit`.
 */
export function folderCandidates(
  project: { projectNo: string; name: string | null; brand: string | null },
  paths: string[], isOldLayout: (path: string) => boolean, limit = 6,
): FolderCandidate[] {
  const out: FolderCandidate[] = [];
  const seen = new Set<string>();
  const digits = projectDigits(project.projectNo);
  if (digits) {
    const re = new RegExp(`(^|[^0-9])${digits}([^0-9]|$)`);
    for (const p of paths) {
      const name = p.split('/').pop() ?? '';
      if (re.test(name) && !seen.has(p)) { seen.add(p); out.push({ path: p, reason: 'number', oldLayout: isOldLayout(p) }); }
    }
  }
  const words = addressWords(`${project.name ?? ''} ${project.brand ?? ''}`);
  if (words.size >= 2) {
    const scored = paths
      .filter(p => !seen.has(p))
      .map(p => { const fw = addressWords(p.split('/').pop() ?? ''); let n = 0; for (const w of words) if (fw.has(w)) n++; return { p, n }; })
      .filter(x => x.n >= 2)
      .sort((a, b) => b.n - a.n);
    for (const { p } of scored) out.push({ path: p, reason: 'address', oldLayout: isOldLayout(p) });
  }
  return out.slice(0, limit);
}
