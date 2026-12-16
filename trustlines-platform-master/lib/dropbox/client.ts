import { Dropbox } from 'dropbox';

// One client per server instance. A new client had no access token yet, so every request first
// refreshed it with Dropbox (~400 ms on top of the real call). The SDK refreshes the shared
// client's token by itself when it expires.
let shared: Dropbox | null = null;

export function getDropboxClient(): Dropbox {
  // A Dropbox team (Business) account keeps shared team folders in the team space; with its root
  // namespace id set, paths resolve from the team root instead of the member's own folder.
  const ns = process.env.DROPBOX_ROOT_NAMESPACE_ID?.trim();
  shared ??= new Dropbox({
    clientId:     process.env.DROPBOX_APP_KEY!,
    clientSecret: process.env.DROPBOX_APP_SECRET!,
    refreshToken: process.env.DROPBOX_REFRESH_TOKEN!,
    fetch:        globalThis.fetch.bind(globalThis),
    ...(ns ? { pathRoot: JSON.stringify({ '.tag': 'root', root: ns }) } : {}),
  });
  return shared;
}

// ─── The projects Dropbox (TRUST LINES team) ────────────────────────────────────────────────────
// Project folders live in the team Dropbox (DROPBOX_PROJECTS_* app); everything else — Marketing,
// Sales, IT, Design — stays in the first account above. The two accounts have different top
// folders, so a path tells which account it belongs to (dropboxForPath).

let projectsShared: Promise<Dropbox> | null = null;

export function projectsDropboxConfigured(): boolean {
  return !!(process.env.DROPBOX_PROJECTS_APP_KEY && process.env.DROPBOX_PROJECTS_APP_SECRET && process.env.DROPBOX_PROJECTS_REFRESH_TOKEN);
}

/** The team Dropbox, rooted at the team space (so /TRUSTLINES/… resolves). Falls back to the first account when not configured. */
export function getProjectsDropboxClient(): Promise<Dropbox> {
  if (!projectsDropboxConfigured()) return Promise.resolve(getDropboxClient());
  projectsShared ??= (async () => {
    const base = {
      clientId:     process.env.DROPBOX_PROJECTS_APP_KEY!,
      clientSecret: process.env.DROPBOX_PROJECTS_APP_SECRET!,
      refreshToken: process.env.DROPBOX_PROJECTS_REFRESH_TOKEN!,
      fetch:        globalThis.fetch.bind(globalThis),
    };
    let ns = process.env.DROPBOX_PROJECTS_ROOT_NAMESPACE_ID?.trim();
    if (!ns) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const acct = (await new Dropbox(base).usersGetCurrentAccount()).result as any;
      ns = acct.root_info?.root_namespace_id as string | undefined;
    }
    return new Dropbox({ ...base, ...(ns ? { pathRoot: JSON.stringify({ '.tag': 'root', root: ns }) } : {}) });
  })().catch(e => { projectsShared = null; throw e; });
  return projectsShared;
}

/** Top folders of the team Dropbox. Comma-separated env override. */
export const PROJECTS_DROPBOX_TOPS = (process.env.DROPBOX_PROJECTS_TOP_FOLDERS ?? '/TRUSTLINES,/Trust Server,/T LINES  USA,/Resource and Research')
  .split(',').map(s => s.trim().toLowerCase().replace(/\/+$/, '')).filter(Boolean);

/** Does this path live in the team (projects) Dropbox? */
export function isProjectsDropboxPath(path: string | null | undefined): boolean {
  if (!path || !projectsDropboxConfigured()) return false;
  const p = path.toLowerCase();
  return PROJECTS_DROPBOX_TOPS.some(t => p === t || p.startsWith(t + '/'));
}

/** The Dropbox account a path belongs to. */
export function dropboxForPath(path: string | null | undefined): Promise<Dropbox> {
  return isProjectsDropboxPath(path) ? getProjectsDropboxClient() : Promise.resolve(getDropboxClient());
}

// Temporary links live 4 hours; reusing one for an hour skips a Dropbox call when a file is opened
// again (viewer back / forward, the same PDF opened by several people on one instance).
const LINK_TTL_MS = 60 * 60 * 1000;
const links = new Map<string, { link: string; until: number }>();

export async function cachedTemporaryLink(path: string): Promise<string> {
  const key = path.toLowerCase();
  const hit = links.get(key);
  if (hit && hit.until > Date.now()) return hit.link;
  const link = (await (await dropboxForPath(path)).filesGetTemporaryLink({ path })).result.link;
  if (links.size > 2000) links.clear();
  links.set(key, { link, until: Date.now() + LINK_TTL_MS });
  return link;
}
