// Data checks (migration 169): pure functions over data the app already holds. Each returns the
// problems it finds; lib/dataAlerts/run.ts stores them and notifies. Add a new check here, then
// call it from run.ts.

export type AlertSeverity = 'high' | 'medium';

export interface AlertDetail { label: string; sub?: string | null; href?: string | null }

export interface FoundAlert {
  check: string;
  subject: string;
  severity: AlertSeverity;
  title: string;
  body: string;
  details: AlertDetail[];
  /** What exactly was seen; a dismissed alert comes back when this changes. */
  fingerprint: string;
}

export const CHECK_LABEL: Record<string, string> = {
  duplicate_deal_number: 'Same project number on several deals',
  placed_without_source: 'On the board, but no system has its data',
};

export interface DealRow {
  id: string;
  kind: 'opportunity' | 'potential';
  code: string | null;
  title: string | null;
  brand: string | null;
  stage: string | null;
  stageLabel: string | null;
  createdAt: string | null;
  href: string;
}

const LOST = new Set(['closed_lost', 'lost']);
/** One line: ClickUp titles sometimes carry line breaks and double spaces. */
const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const WON = new Set(['closed_won']);

/**
 * Two or more deals carry the same project number. Lost deals are left out (a quote lost, then
 * won again, is normal history). Two OPEN deals with one number are "high": one is usually a copy.
 * Won ones sharing a number may be parts of one job (a residence's kitchen and bathroom) — "medium",
 * and dismissable.
 */
export function duplicateDealNumbers(deals: DealRow[]): FoundAlert[] {
  const byCode = new Map<string, DealRow[]>();
  for (const d of deals) {
    const code = (d.code ?? '').trim().toUpperCase();
    if (!code || LOST.has(d.stage ?? '')) continue;
    (byCode.get(code) ?? byCode.set(code, []).get(code)!).push(d);
  }
  const out: FoundAlert[] = [];
  for (const [code, list] of byCode) {
    if (list.length < 2) continue;
    const open = list.filter(d => !WON.has(d.stage ?? ''));
    const brand = clean(list.find(d => d.brand)?.brand) || null;
    const severity: AlertSeverity = open.length >= 2 ? 'high' : 'medium';
    out.push({
      check: 'duplicate_deal_number',
      subject: code,
      severity,
      title: `#${code}${brand ? ` ${brand}` : ''}: ${list.length} deals have this number`,
      body: severity === 'high'
        ? `${open.length} open deals share #${code}, so the board shows ${open.length} cards for one project. If one is a copy, close or delete it in ClickUp; if they are separate jobs, give each its own number.`
        : `${list.length} won deals share #${code}. If they are parts of one job, mark this "It's fine"; otherwise give each its own number.`,
      details: list.map(d => ({
        label: clean(d.title) || clean(d.brand) || 'Untitled deal',
        sub: [d.stageLabel ?? d.stage, d.createdAt ? `opened ${d.createdAt.slice(0, 10)}` : null].filter(Boolean).join(' · '),
        href: d.href,
      })),
      fingerprint: list.map(d => d.id).sort().join(','),
    });
  }
  return out;
}

export interface PlacedRow { projectNo: string; stage: string; stageLabel: string; setAt: string | null }

/**
 * A PM put a project on the board by hand, but neither the Trust System nor our projects know it,
 * so its card has no production, finance or project data (e.g. an old job only ClickUp knows).
 */
export function placedWithoutSource(p: {
  placed: PlacedRow[];
  trustNos: Set<string>;
  appNos: Set<string>;
  dealByNo: Map<string, DealRow>;
}): FoundAlert[] {
  const out: FoundAlert[] = [];
  for (const o of p.placed) {
    if (p.trustNos.has(o.projectNo) || p.appNos.has(o.projectNo)) continue;
    const deal = p.dealByNo.get(o.projectNo) ?? null;
    out.push({
      check: 'placed_without_source',
      subject: o.projectNo,
      severity: deal ? 'medium' : 'high',
      title: `#${o.projectNo}${deal?.brand ? ` ${clean(deal.brand)}` : ''}: on the board in ${o.stageLabel}, but no system has its data`,
      body: deal
        ? `A PM placed #${o.projectNo} in ${o.stageLabel}. It is not in the Trust System and not opened as a project here, so its card shows only the Sales deal. Open it in the Trust System if it still has production, or as a project here.`
        : `A PM placed #${o.projectNo} in ${o.stageLabel}, but no system knows this number — not the Trust System, not our projects, not a Sales deal. Check the number.`,
      details: deal ? [{ label: clean(deal.title) || clean(deal.brand) || 'Sales deal', sub: deal.stageLabel ?? deal.stage, href: deal.href }] : [],
      fingerprint: `${o.stage}|${deal?.id ?? '-'}`,
    });
  }
  return out;
}
