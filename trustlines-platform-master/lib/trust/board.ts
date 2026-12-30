// Trust System projects on the TLines dashboard — read-only.
//
// Projects are worked by their Trust number ("490" = ClickUp's STNE490). Which board section a
// project sits in comes from its types (items), in this order — the first that matches wins:
//   Shipped                 a type has a container number and a container date today or earlier
//   To Production           a type is TO_ORDER
//   Production In Progress  a type is ORDERED (or already past it: ready, received, …)
//   Technical / PO + PF     a type has a PF code
//   Finalization            the project is in the Trust System at all
// Ready For Installation / Installation Scheduled aren't known to Trust.

export type TrustStage = 'shipped' | 'to_production' | 'in_production' | 'technical' | 'finalization';

export interface TrustItem {
  type: string | null;
  status: string | null;
  pfCode: string | null;
  pfSignStatus?: string | null;
  poSignStatus?: string | null;
  containerNo: string | null;
  containerDate: string | null;
  /** Stable row key (lib/board/partialShip withItemKeys) — set by the dashboard, not the Trust System. */
  key?: string;
  /** On the rest's card of a partly shipped project: this row already left (Partial Shipped). Dashboard only. */
  sentEarly?: boolean;
}

export interface TrustProject {
  id: string;
  projectNo: string;
  name: string;
  address: string | null;
  bucket: string;          // region code: TLINES_NE, TLINES_SE, TLINES_NW, CVW
  status: string;          // PRE_PROJECT | DONE
  types: string[] | null;
  createdAt: string;
  deletedAt: string | null;
  items: TrustItem[] | null;
  /** Which year / half the Trust Excel board puts the project in (2026, "SECOND_HALF"). */
  halfYear?: number | string | null;
  halfOfYear?: string | null;
}

export interface TrustBoardEntry {
  stage: TrustStage;
  note: string | null;
  onHold: boolean;
  dateISO: string;         // shipped: latest container date; else when the project was created
}

/** Production statuses at or past "ordered" (before it leaves on a container). */
export const PAST_ORDERED = new Set(['ORDERED', 'BOOKS_IN_PROGRESS', 'HOLD_BOOKS', 'READY', 'READY_TO_RECEIVE', 'RECEIVED', 'SENT_TO_TLINES', 'PARTIAL_SENT', 'SENT']);
export const HOLD = new Set(['HOLD_T', 'HOLD_PM']);

/**
 * A project is On Hold only when EVERY one of its types is on hold (all of that type's rows HOLD_T /
 * HOLD_PM). One held type doesn't stop the project: it keeps its stage and dates, and the held
 * type shows its own Hold status next to it.
 */
export function allTypesOnHold(items: readonly { type: string | null; status: string | null }[]): boolean {
  const held = new Map<string, boolean>();
  for (const i of items) {
    const t = typeLabel(i.type) ?? i.type ?? '';
    held.set(t, (held.get(t) ?? true) && !!i.status && HOLD.has(i.status));
  }
  return held.size > 0 && [...held.values()].every(Boolean);
}

export function typeLabel(type: string | null): string | null {
  if (!type) return null;
  return type.toLowerCase().replace(/(^|[\s_-])\w/g, s => s.toUpperCase()).replace(/_/g, ' ');
}

/** "Image · Ready to receive", one per type (a type in several states lists each). */
export function typeStatuses(p: TrustProject): string[] {
  const byType = new Map<string, Set<string>>();
  for (const i of p.items ?? []) {
    const t = typeLabel(i.type); const s = typeLabel(i.status);
    if (!t || !s) continue;
    if (!byType.has(t)) byType.set(t, new Set());
    byType.get(t)!.add(s.charAt(0) + s.slice(1).toLowerCase());
  }
  return [...byType].map(([t, ss]) => `${t} · ${[...ss].join(', ')}`);
}

/** Per type, its rows' statuses as the Trust System writes them ("WAITING_PAYMENT") — the card's coloured chips. */
/** One chip for the whole job: every Full Solution type is there and all of them share one status. */
export const FULL_SOLUTION = 'Full Solution';
const FULL_SOLUTION_TYPES = ['Shelving', 'Millwork', 'Ceiling', 'Image'];

export function typeStatusChips(p: TrustProject): { type: string; statuses: string[] }[] {
  const byType = new Map<string, Set<string>>();
  for (const i of p.items ?? []) {
    const t = typeLabel(i.type);
    const s = (i.status ?? '').trim().toUpperCase();
    if (!t || !s) continue;
    if (!byType.has(t)) byType.set(t, new Set());
    byType.get(t)!.add(s);
  }
  const chips = [...byType].map(([type, ss]) => ({ type, statuses: [...ss] }));
  // Shelving, Millwork, Ceiling and Image all in the same single status → "Full Solution · <status>".
  const one = chips[0]?.statuses.length === 1 ? chips[0].statuses[0] : null;
  const full = !!one && FULL_SOLUTION_TYPES.every(t => byType.has(t))
    && chips.every(c => c.statuses.length === 1 && c.statuses[0] === one);
  return full ? [{ type: FULL_SOLUTION, statuses: [one] }] : chips;
}

const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))];

/** Section, card note and date for one Trust project. `today` is yyyy-mm-dd. */
export function classifyTrustProject(p: TrustProject, today: string): TrustBoardEntry {
  const items = p.items ?? [];
  const isShipped = (i: TrustItem) => !!i.containerNo?.trim() && !!i.containerDate && i.containerDate.slice(0, 10) <= today;
  const onHold = allTypesOnHold(items);
  const created = p.createdAt.slice(0, 10);

  const shipped = items.filter(isShipped);
  if (shipped.length) {
    const notShipped = uniq(items.filter(i => !isShipped(i)).map(i => typeLabel(i.type)));
    const containers = uniq(shipped.flatMap(i => (i.containerNo ?? '').split(',').map(c => c.trim())));
    const last = shipped.map(i => i.containerDate!.slice(0, 10)).sort().at(-1)!;
    const note = [
      containers.length ? containers.map(typeLabel).join(', ') : null,
      notShipped.length ? `Not shipped: ${notShipped.join(', ')}` : 'All shipped',
    ].filter(Boolean).join(' · ');
    return { stage: 'shipped', note, onHold, dateISO: last };
  }
  if (items.some(i => i.status === 'TO_ORDER')) return { stage: 'to_production', note: null, onHold, dateISO: created };
  if (items.some(i => !!i.status && PAST_ORDERED.has(i.status))) return { stage: 'in_production', note: null, onHold, dateISO: created };
  const withPf = uniq(items.filter(i => i.pfCode?.trim()).map(i => typeLabel(i.type)));
  if (withPf.length) return { stage: 'technical', note: `PF code: ${withPf.join(', ')}`, onHold, dateISO: created };
  return { stage: 'finalization', note: null, onHold, dateISO: created };
}

const TRUST_DEFAULT_URL = 'https://trust-excel.vercel.app/api';

const clean = (v: string | undefined) => v?.trim().replace(/^["']|["']$/g, '').trim() || undefined;

/**
 * Every live Trust project (not finished, not deleted). Never throws: when the Trust System
 * can't be read, `error` says why (missing env, HTTP status, network) so the board can show it.
 */
/**
 * The Trust System API's base URL (ending in /api), its key and a "host, key variable" label for
 * messages — or why it isn't configured. Server-side only (the key never reaches the browser).
 */
export function trustConnection(): { base: string; key: string; where: string } | { error: string } {
  let raw = clean(process.env.TRUST_API_URL)?.replace(/\/+$/, '');
  // A value that isn't a web address (prod once had an email address here) falls back to the
  // Trust System's own address instead of leaving the board empty.
  if (raw && !/^https?:\/\//i.test(raw)) {
    console.warn('[trust board] TRUST_API_URL is not a URL — using', TRUST_DEFAULT_URL);
    raw = TRUST_DEFAULT_URL;
  }
  const keyName = clean(process.env.TRUST_API_KEY) ? 'TRUST_API_KEY' : 'INTEGRATION_API_KEY';
  const key = clean(process.env[keyName]);
  if (!raw || !key) return { error: `not configured (${!raw ? 'TRUST_API_URL' : 'TRUST_API_KEY'} missing)` };
  // The API lives under /api — accept the URL with or without it.
  const base = /\/api$/.test(raw) ? raw : `${raw}/api`;
  // Named in every message (host + which key variable) — not secret, and it's what tells a
  // wrong deployment / wrong key apart when prod differs from local.
  let host = raw;
  try { host = new URL(base).host; } catch { /* keep raw */ }
  return { base, key, where: `${host}, ${keyName}` };
}

// The whole Trust System list is one ~640 KB answer that takes most of a second, and the dashboard
// asked for it on every page load. Kept here for a short while (per server instance) and shared by
// requests that ask at the same time; a failed read is never kept. Callers that must see a project
// created a moment ago (creating one, picking a free number, writing to one) pass { fresh: true }.
const TRUST_LIST_TTL_MS = 30_000;
let trustList: { at: number; key: string; all: TrustProject[] } | null = null;
let trustListLoading: { key: string; promise: Promise<{ all: TrustProject[] } | { error: string }> } | null = null;

/** Forget the kept list (after creating a Trust project). */
export function forgetTrustProjects(): void {
  trustList = null;
}

export async function loadTrustProjects({ includeDone = false, fresh = false }: { includeDone?: boolean; fresh?: boolean } = {}): Promise<{ projects: TrustProject[]; error: string | null }> {
  const conn = trustConnection();
  if ('error' in conn) return { projects: [], error: conn.error };
  const cacheKey = `${conn.base}|${conn.key.length}`;
  let got: { all: TrustProject[] } | { error: string };
  if (!fresh && trustList && trustList.key === cacheKey && Date.now() - trustList.at < TRUST_LIST_TTL_MS) {
    got = { all: trustList.all };
  } else if (!fresh && trustListLoading && trustListLoading.key === cacheKey) {
    got = await trustListLoading.promise;
  } else {
    const promise = fetchTrustList(conn);
    if (!fresh) trustListLoading = { key: cacheKey, promise };
    try { got = await promise; } finally { if (trustListLoading?.promise === promise) trustListLoading = null; }
    if ('all' in got) trustList = { at: Date.now(), key: cacheKey, all: got.all };
  }
  if ('error' in got) return { projects: [], error: got.error };
  const { all } = got;
  // Finished (DONE) projects only when asked — e.g. a supplier's work history.
  const live = all.filter(p => !p.deletedAt && (includeDone || p.status !== 'DONE'));
  if (!live.length) return { projects: [], error: `no projects returned (${all.length} in total) — ${conn.where}` };
  return { projects: live, error: null };
}

async function fetchTrustList({ base, key, where }: { base: string; key: string; where: string }): Promise<{ all: TrustProject[] } | { error: string }> {
  const all: TrustProject[] = [];
  try {
    for (let page = 1; page <= 50; page++) {
      const res = await fetch(`${base}/projects?page=${page}&limit=100`, {
        headers: { 'X-API-Key': key },
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}${res.status === 401 || res.status === 403 ? ' (API key rejected)' : res.status === 404 ? ' (wrong TRUST_API_URL?)' : ''}`);
      const body = await res.json() as { data?: TrustProject[] };
      const rows = body.data ?? [];
      all.push(...rows);
      if (rows.length < 100) break;
    }
  } catch (e) {
    const msg = e instanceof Error ? (e.name === 'TimeoutError' ? 'timed out' : e.message) : String(e);
    console.error('[trust board] projects unavailable:', msg);
    return { error: `${msg} — ${where}` };
  }
  return { all };
}
