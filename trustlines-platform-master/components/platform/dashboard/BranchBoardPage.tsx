import type { ReactNode } from 'react';
import { canEditInstallations } from '@/lib/installations/access';
import { applyStageOverrides, loadStageOverrides } from '@/lib/board/stageOverride';
import { BOARD_YEAR_KEY, loadCardYears, trustPeriod, type CardPeriod } from '@/lib/board/cardYear';
import { BOARD_PLACEMENT_KEY, applyPlacements, loadPlacements, type PlacedCard } from '@/lib/board/placements';
import { WonDealPrompts } from '@/components/platform/dashboard/WonDealPrompts';
import { LiveRefresh } from '@/components/platform/shared/LiveRefresh';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { redirect as nextRedirect } from 'next/navigation';
import { REGIONS, SERVICE_LINE_VALUES, serviceLineFromCode, serviceLineFromIndustry } from '@/lib/regions';
import { fetchInChunks } from '@/lib/supabase/chunkedIn';
import { regionLogoByCode } from '@/lib/regionLogo';
import { getAssignedRegions, regionAllows } from '@/lib/access/regionScope';
import { MARKETING_ROLES } from '@/lib/marketing/roles';
import { SALES_HANDOFF_ROLES, SALES_INTAKE_ROLES } from '@/lib/sales/roles';
import { isActiveCustomerDeal, loadActiveCustomers, loadClientOpportunities, loadKeyClients, type ClientOpportunityRow } from '@/lib/keyClients/server';
import { buildMatcher, nameTokens, projectNumber } from '@/lib/keyClients/match';
import { quickViewLink } from '@/lib/marketing/quickViewLink';
import { KEY_CLIENT_ADMIN_ROLES } from '@/lib/keyClients/roles';
import { NO_PF_ROLES } from '@/lib/production/access';
import { classifyTrustProject, loadTrustProjects, typeLabel, typeStatuses, typeStatusChips, type TrustItem, type TrustProject, type TrustStage } from '@/lib/trust/board';
import { BranchBoard, type BoardColumn, type BoardSection, type BoardCardItem, type BoardGantt } from '@/components/platform/dashboard/BranchBoard';
import type { DashboardGanttData } from '@/components/platform/dashboard/DashboardGantt';
import { loadGanttStageData } from '@/lib/installations/ganttData';
import { tableMissing } from '@/lib/installations/access';
import type { InstallTeam, Installation } from '@/lib/installations/compute';
import { DailyOverview, TopSummaryRow, type ApprovalSummaryItem, type KpiItem } from '@/components/platform/dashboard/TopSummaryRow';
import { StatTile } from '@/components/platform/dashboard/StatTile';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { PROJECT_OPEN_KEY } from '@/lib/projects/quickOpenShared';
import { BOARD_ARCHIVE_KEY, archiveKey, loadArchivedKeys } from '@/lib/board/archive';
import { BOARD_TIMELINE_KEY, PLANNED_STAGES, cardTimeline, utcToday } from '@/lib/board/timeline';
import { loadTimelineSettings } from '@/lib/board/timelineServer';
import { defaultCompanySideForRole } from '@/lib/profile/metadata';
import { trustDashboard } from '@/lib/dashboard/trustView';
import { hidesTlinesData } from '@/lib/dashboard/tlinesBoundary';
import { buildDealNames, type DealName } from '@/lib/board/cardName';
import {
  BriefcaseBusiness, ClipboardPenLine, DraftingCompass, Factory, Hammer, PackageOpen, Pause, PenLine, Ship,
  type LucideIcon,
} from 'lucide-react';
import { isoDateToDMY as fmtDate } from '@/lib/formatters';
import { ownProjectsOnly, seesAllProjects } from '@/lib/permissions/ownProjects';
import { BOARD_COMPANY_KEY, boardAssignAllowed, boardRightAllowed } from '@/lib/board/assignAccess';
import { isInstalling as installingOn, loadStageSpells } from '@/lib/board/stageHistory';
import { itemsLeft, itemsOf, siteFor, typesOnSite } from '@/lib/installations/split';
import { rowToken } from '@/lib/board/partialShipToken';
import { PARTIAL_SHIP_KEY, PARTIAL_SHIP_OWN_KEY, loadPartialShipments, splitShipped, withItemKeys, type PartialInfo } from '@/lib/board/partialShip';
import { withDashboardOnly } from '@/lib/permissions/dashboardOnly';
import { DataAlertsStrip } from '@/components/platform/dataAlerts/DataAlertsStrip';
import type { StageSpell } from '@/lib/board/stageSpell';

// Shared by /tlines-pm (layout "board", the branch board as it always was) and /dashboard
// (layout "dashboard", Figma TRUST-LINES ERP → "General Manager" node 767:13745): same data,
// same visibility rules and the same board filters — only the page chrome differs.
export type BranchBoardLayout = 'board' | 'dashboard';

// Figma "General Manager" KPI row (818:31798): navy, t4, t4, t9 (Deals Closed), t6 (last tile).
const TILE_TONES = [
  { color: 'var(--ui-btn-solid)', onColor: 'var(--ui-surface-elevated)' },
  { color: 'var(--status-t4-fg)', onColor: 'var(--status-t4-bg)' },
  { color: 'var(--status-t4-fg)', onColor: 'var(--status-t4-bg)' },
  { color: 'var(--status-t9-fg)', onColor: 'var(--status-t9-bg)' },
  { color: 'var(--status-t6-fg)', onColor: 'var(--status-t6-bg)' },
];
const TILE_ICON: Record<KpiItem['key'], LucideIcon> = {
  active: BriefcaseBusiness, design: DraftingCompass, production: Factory, finalizing: Hammer, approvals: ClipboardPenLine,
  to_sign: PenLine, to_order: PackageOpen, on_hold: Pause, shipped: Ship,
};

// Same set /marketing/opportunities uses to gate its own quick-view edits — reused here so
// the popup opened from the dashboard board follows the exact same edit rule, not a new one.
const OPPORTUNITY_EDIT_ROLES = [...SALES_HANDOFF_ROLES, ...MARKETING_ROLES];

// Design: Figma "Tlines-Websites" → "Desktop - 17" (node 60:1139). Replaced the old
// company-wide dashboard entirely — that page (temporarily kept at /old-dashboard for
// comparison) has since been deleted; this is the only dashboard now.
//
// Column = real T-Lines region (lib/regions.ts). Visibility reuses the existing region-scope
// rule (lib/access/regionScope.ts, already live for marketing_pr/sales_rep on Opportunities):
// an account with assigned_regions = [] sees every column; one with specific regions set sees
// only those — "bazıları belirli bölümleri görür, bazıları hepsini" from a single, already-
// audited rule, not a new permission.
//
// Row mapping — projects.current_stage only has 5 values (migration 007), fewer than the
// design's 7 rows. Best-effort mapping below; "To Production" and "Shipped" have no
// distinguishing signal in the data model yet and are always empty until that's defined.
// Colours: Figma "General Manager" board (node 818:12353) — --board-* tokens in globals.css.
// Installation / Completed (2026-11-16) come from the installation plan (installations table,
// /tlines-pm/installation): In Progress / Delayed / On Hold, or started by date → Installation;
// status Completed → Completed. Only for people who may open the installation plan.
const boardTone = (k: string) => ({ accent: `var(--board-${k}-fg)`, bg: `var(--board-${k}-bg)`, solid: `var(--board-${k}-fg)` });
const SECTION_DEFS = [
  { key: 'opportunity',   label: 'Clients Opportunity',    ...boardTone('opportunity') },
  { key: 'active_opportunity', label: 'Active Opportunity', ...boardTone('active-opportunity') },
  { key: 'finalization',  label: 'Finalization',           ...boardTone('finalization') },
  { key: 'technical',     label: 'Technical / PO + PF',    ...boardTone('technical') },
  { key: 'to_production', label: 'To Production',          ...boardTone('to-production') },
  { key: 'in_production', label: 'Production In Progress', ...boardTone('production') },
  // Part of a project left before the rest (board_partial_shipments, 181): its own card.
  { key: 'partial_shipped', label: 'Partial Shipped',      ...boardTone('partial-shipped') },
  { key: 'shipped',       label: 'Shipped',                ...boardTone('shipped') },
  { key: 'ready',         label: 'Ready For Installation', ...boardTone('ready') },
  { key: 'installation',  label: 'Installation',           ...boardTone('installation') },
  { key: 'completed',     label: 'Completed',              ...boardTone('completed') },
] as const;

// Branch header colours from Figma "General Manager" (818:31888 / 818:32634 / 818:33379 / 818:34126).
const HEADER_COLORS: Record<string, string> = {
  TLINES_NE: '#5E758E',
  TLINES_SE: '#68715B',
  TLINES_NW: 'var(--board-branch-nationwide)',
  CVW:       '#624D46',
};

// Alternating account strips are independent Figma palette values, not calculated shades.
const ACCOUNT_ALT_COLORS: Record<string, string> = {
  TLINES_NE: '#465B6C',
  TLINES_SE: '#3A462B',
  TLINES_NW: '#2D5BA2',
  CVW:       '#79645E',
};

function categoryLabel(values: string[] | null | undefined): string | null {
  return values?.map(v => v.replace(/_/g, ' ')).join(', ') || null;
}

function projectBadge(code: string): [string, string] {
  const i = code.lastIndexOf(' ');
  return i === -1 ? [code, ''] : [code.slice(0, i), `#${code.slice(i + 1)}`];
}

// Opportunities don't get our own `projects.code` until Sales hands them off (they don't have
// a project yet) — but ClickUp's own "PROJECT #" field (e.g. "417-NE") was already captured
// per-row as external_project_code (migration 104). Use that; only fall back to a plain "OP"
// tag for rows imported before that backfill ran.
function opportunityBadge(externalProjectCode: string | null): [string, string] {
  if (!externalProjectCode) return ['OP', ''];
  const i = externalProjectCode.lastIndexOf('-');
  return i === -1 ? [externalProjectCode, ''] : [externalProjectCode.slice(0, i), externalProjectCode.slice(i + 1)];
}

export async function BranchBoardPage({ viewParam, layout, ganttParam = false }: {
  viewParam?: string; layout: BranchBoardLayout;
  /** /dashboard?gantt=1 — show the installation plan's lifecycle Gantt instead of the board. */
  ganttParam?: boolean;
}) {
  const isDashboard = layout === 'dashboard';
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) nextRedirect('/login');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;

  const { data: profileData } = await supabase.from('profiles').select('role, full_name, company_side, dashboard_only').eq('id', user.id).single();
  const profile = profileData as { role: string | null; full_name: string | null; company_side?: string | null } | null;
  const userRole = profile?.role ?? 'ops_manager';
  // What the data checks found (lib/dataAlerts), live — the General Manager / Ops Manager only.
  const alertsStrip = isDashboard && ['general_manager', 'ops_manager'].includes(userRole) ? <DataAlertsStrip /> : null;

  // One page, two dashboards — by the company the person works for (Team → company side):
  // T-Lines (the branch board below) or Trust Lines (lib/dashboard/trustView: the Trust System's
  // production stages). The General Manager sees both and switches between them.
  const side = profile?.company_side ?? defaultCompanySideForRole(userRole);
  const seesBoth = userRole === 'general_manager';
  const view: 'tlines' | 'trust' = seesBoth ? (viewParam === 'trust' ? 'trust' : 'tlines') : side === 'trust_lines' ? 'trust' : 'tlines';

  // Same T-Lines-side boundary as the old dashboard (AGENTS.md §2) — send marketing accounts
  // to their own scoped landing page instead of the branch board.
  if (userRole === 'marketing_pr' || userRole === 'marketing_manager') {
    nextRedirect('/marketing');
  }

  // A Coordinator (profiles.sees_all_projects) sees every region too, not only their assigned ones.
  // These four don't depend on each other: read together, not one after the other.
  const [coordinator, ownRegions, rolePermsRaw, ownOnly] = await Promise.all([
    seesAllProjects(user.id),
    getAssignedRegions(admin, user.id),
    getRolePermissions(admin, userRole),
    // "Sees every T-Lines project" (profiles.sees_all_projects, 156) lifts the own-only rule.
    ownProjectsOnly(userRole, user.id),
  ]);
  const assignedRegions = coordinator ? [] : ownRegions;
  // Trust PM / T-Lines PM pickers on the cards: Roles → "Assign dashboard cards", or a Coordinator.
  const myPerms = withDashboardOnly(rolePermsRaw, (profileData as { dashboard_only?: boolean } | null)?.dashboard_only === true);
  const mayAssign = boardAssignAllowed(userRole, myPerms, coordinator);
  // Company on any card without one: Roles → "Set the company of any dashboard card", or a Coordinator.
  const mayCompanyAny = boardRightAllowed(BOARD_COMPANY_KEY, userRole, myPerms, coordinator);
  // Deals moved to Ready to start / Deal closed ask to go on the board (an alarm button next to Print): Roles → "Add deals to the
  // T-Lines board" (GM and ops manager until set), or a Coordinator (board_deal_placements, 197).
  const prompts = boardRightAllowed(BOARD_PLACEMENT_KEY, userRole, myPerms, coordinator) ? <WonDealPrompts /> : null;
  const visibleRegions = REGIONS.filter(r => regionAllows(assignedRegions, r.code));
  const regionCodes = visibleRegions.map(r => r.code);

  // Projects are read through the user's own RLS session — the same visibility as
  // /projects and /projects/[id] — so the board never lists a project the user cannot
  // open. tlines_pm additionally sees only projects they are assigned to.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let projectQuery = (supabase as any).from('projects')
    .select('id, code, name, current_stage, region, site_location, est_delivery_date, closed_deal_date, created_at, categories, tlines_pm_id, service_line, half_year, half_of_year')
    .in('region', regionCodes)
    .is('deleted_at', null)
    .neq('is_archived', true)
    .eq('is_draft', false);
  if (ownOnly) projectQuery = projectQuery.eq('tlines_pm_id', user.id);

  // "Clients Opportunity" is not every deal: only the open Opportunities/Potentials of our key
  // clients (key_clients, migration 134 — lib/keyClients/server.ts). Trust follows those before
  // they're signed; everything else waits until it's a project.
  const loadClientOpps = async (): Promise<ClientOpportunityRow[]> => {
    try {
      // Key clients' Opportunities with a project number only, like the PROJECTS PROGRESS sheet.
      // No Potentials, and no Leads (other people's unsigned deals): those live in Sales, not here.
      // Active Opportunity (200): a customer with a deal closed since then — key client or not — has
      // its other open deals on the board there. Anyone else's deals stay in Sales.
      const [r, active] = await Promise.all([loadClientOpportunities(admin, { includeLeads: true }), loadActiveCustomers(admin)]);
      return Object.values(r.regions).flat()
        .filter(o => o.kind === 'opportunity' && !!o.projectNo && !!o.region && regionCodes.includes(o.region))
        .flatMap(o => isActiveCustomerDeal(o, active) ? [{ ...o, boardStage: 'active_opportunity' as const }] : o.isClient ? [o] : []);
    } catch (e) {
      console.error('[dashboard] client opportunities unavailable (migration 134?):', e instanceof Error ? e.message : e);
      return [];
    }
  };
  // Finalization → Shipped come from the Trust System, by project number (lib/trust/board.ts).
  // The Trust Lines dashboard shows every branch; the T-Lines one only the viewer's regions.
  // The board's "Accounts" view groups every card under its client: a key client when the name
  // matches one (same rule as Clients Opportunity, lib/keyClients/match), else the card's own name.
  // A card's name comes from its Sales deal (lib/board/cardName.ts): the Brand when filled
  // ("VIC" for #1188), else the lead's customer name, else the Trust / project name. The deal is
  // found by project number AND address. Read on every page load, so a Sales edit shows at once.
  // Every deal's company by project number — won and lost deals too, as the Company API reads it
  // (app/api/tlines-dashboard/company): else a Trust card shows "Choose the company" while the API
  // finds one on a closed deal and refuses.
  const anyDealCompanyByNo = new Map<string, string>();
  const loadDealNames = async (): Promise<DealName[]> => {
    type Row = { id: string; title: string | null; brand: string | null; external_project_code: string | null; project_id?: string | null;
      industry_raw: string | null; prospects: { organization_name: string | null; display_name: string | null } | null };
    const toDeal = (kind: DealName['kind']) => (r: Row): DealName => {
      const no = projectNumber(r.external_project_code);
      const c = serviceLineFromIndustry(r.industry_raw) ?? serviceLineFromCode(r.external_project_code);
      if (no && c && !anyDealCompanyByNo.has(no)) anyDealCompanyByNo.set(no, c);
      return dealName(kind, r);
    };
    const dealName = (kind: DealName['kind'], r: Row): DealName => ({
      kind, id: r.id, projectNo: r.external_project_code, projectId: r.project_id ?? null, address: r.title, brand: r.brand,
      customer: r.prospects?.organization_name || r.prospects?.display_name || null,
    });
    try {
      const [o, pt] = await Promise.all([
        admin.from('opportunities').select('id, title, brand, external_project_code, project_id, industry_raw, prospects(organization_name, display_name)')
          .is('deleted_at', null).order('updated_at', { ascending: false }).limit(5000),
        admin.from('prospect_potentials').select('id, title, brand, external_project_code, industry_raw, prospects(organization_name, display_name)')
          .is('deleted_at', null).order('updated_at', { ascending: false }).limit(5000),
      ]) as unknown as [{ data: Row[] | null }, { data: Row[] | null }];
      return [...(o.data ?? []).map(toDeal('opportunity')), ...(pt.data ?? []).map(toDeal('potential'))];
    } catch { return []; }
  };
  const loadAccountMatcher = async () => {
    try { return buildMatcher((await loadKeyClients(admin)).clients); } catch { return buildMatcher([]); }
  };
  // Reads further down that need nothing from the ones below: started now, awaited where used, so
  // they run alongside the big round instead of one after another at the end (each is a round
  // trip to the database). The ones only the T-Lines board uses start only for that view.
  type InstallRow = {
    id: string; project_no: string | null; project_name: string | null; branch: string | null; city_state: string | null;
    planned_start: string | null; planned_finish: string | null; team: string | null; scope: string | null;
    pm_name: string | null; status: string | null; blockers: string | null; types?: string[] | null; deleted_at?: string | null;
  };
  // The installation plan (installations, 142 / 179), rows in its trash left out. Read for every
  // viewer: the types taken into installation leave their project's card (lib/installations/split).
  // Only people allowed to open the plan get its Installation / Completed cards (below).
  // A Supabase query is a "thenable", not a Promise: it only runs once something calls .then, and it
  // has no .catch. start() runs it now and keeps a failure from being reported as unhandled while it
  // waits — the error still surfaces where the value is awaited.
  const start = <T,>(q: PromiseLike<T>): Promise<T> => { const p = Promise.resolve(q); p.catch(() => {}); return p; };
  const planRowsP: Promise<InstallRow[]> = regionCodes.length === 0 ? Promise.resolve([]) : admin.from('installations').select('*')
    .order('sort_order', { ascending: true }).limit(2000)
    .then((r: { data: InstallRow[] | null; error: { message: string } | null }) => {
      if (r.error) console.error('[dashboard] installation plan unavailable (migration 142?):', r.error.message);
      return (r.data ?? []).filter(i => !i.deleted_at);
    });
  start(planRowsP);
  const partialsP = start(regionCodes.length === 0 ? Promise.resolve(new Map()) : loadPartialShipments(admin));
  const later = view === 'tlines' ? {
    overrides: start(loadStageOverrides(admin)),
    placements: start(loadPlacements(admin)),
    years: start(loadCardYears(admin)),
    archived: start(loadArchivedKeys(admin)),
    spells: start(loadStageSpells(admin)),
    timeline: start(loadTimelineSettings(admin)),
    marketing: start<{ data: { id: string; full_name: string }[] | null }>(admin.from('profiles')
      .select('id, full_name')
      .in('role', ['marketing_pr', 'marketing_manager', 'sales_rep', 'sales_marketing_manager', 'ops_manager', 'general_manager'])
      .eq('is_active', true).order('full_name', { ascending: true })),
  } : null;

  const [{ data: projectRows }, opportunities, trust, accountMatcher, dealRows] = regionCodes.length === 0 && view === 'tlines'
    ? [{ data: [] }, [] as ClientOpportunityRow[], { projects: [], error: null }, buildMatcher([]), [] as DealName[]]
    : await Promise.all([projectQuery, loadClientOpps(), loadTrustProjects(), loadAccountMatcher(), loadDealNames()]);
  const dealNames = buildDealNames(dealRows, projectNumber);
  // `alts`: other names of the same job (its Trust System / plan name). A card's Sales brand can be
  // the store's own name ("RICHFILED FOOD MART") while the job belongs to a key client ("HUB"):
  // the account is the first key client any of its names matches.
  const accountOf = (name: string | null | undefined, keyClientId?: string, keyClientName?: string, alts: (string | null | undefined)[] = []) => {
    if (keyClientId && keyClientName) return { key: `kc:${keyClientId}`, name: keyClientName };
    for (const n of [name, ...alts]) {
      const kc = accountMatcher.byName(n);
      if (kc) return { key: `kc:${kc.id}`, name: kc.name };
    }
    // "ALBURAK 1" / "ALBURAK 2" are the same client's sites: drop a trailing site number.
    const base = (name ?? '').trim().replace(/[\s#-]*\d+$/, '').trim() || (name ?? '').trim();
    const tokens = nameTokens(base);
    return { key: tokens.length ? `n:${tokens.join(' ')}` : 'n:', name: base || 'No client' };
  };
  const trustProjects = trust.projects;
  // Which year / half each Trust project is (the Trust Excel board), by exact number and by digits —
  // for the plan rows and placed jobs that stand for it (board_card_years, 198, holds the rest).
  const trustPeriodByNo = new Map<string, CardPeriod>();
  for (const tp of trustProjects) {
    const per = trustPeriod(tp);
    if (!per) continue;
    trustPeriodByNo.set(tp.projectNo.toUpperCase(), per);
    const n = projectNumber(tp.projectNo);
    if (n && !trustPeriodByNo.has(n)) trustPeriodByNo.set(n, per);
  }
  // A number the Trust System already has is a closed job: its Trust card stands for it, so its
  // still-open Sales deal (ClickUp not moved to DEAL CLOSED yet) gets no second card.
  const trustNos = new Set(trustProjects.map(p => projectNumber(p.projectNo)).filter((n): n is string => !!n));
  // Every number the Trust System has, finished jobs too (same cached list): a project of ours
  // with none of these is new — it starts on the T-Lines side, in Clients Opportunity.
  const allTrustNos = trust.error ? null : new Set((await loadTrustProjects({ includeDone: true })).projects
    .map(p => projectNumber(p.projectNo)).filter((n): n is string => !!n));
  const dealNos = new Set(opportunities.map(o => projectNumber(o.projectNo)).filter((n): n is string => !!n));
  // A project number's Trust System name ("HUB"), for the account of cards named after their brand.
  const trustNameByNo = new Map<string, string>();
  for (const tp of trustProjects) { const n = projectNumber(tp.projectNo); if (n && tp.name && !trustNameByNo.has(n)) trustNameByNo.set(n, tp.name); }
  // "Assign to" on every card, one person per card per stage (board_assignees, migration 137) —
  // empty until it's applied. Keyed "kind:id:stage".
  const boardIds = [...trustProjects.map(p => p.id), ...opportunities.map(o => o.id)];
  const [assignRows, { data: allUsers }] = await Promise.all([
    fetchInChunks(boardIds, chunk => admin.from('board_assignees').select('item_kind, item_id, stage, user_id').in('item_id', chunk))
      .catch(() => []),   // table not there yet (migration 137)
    admin.from('profiles').select('id, full_name, role, company_side').eq('is_active', true).not('full_name', 'is', null).order('full_name', { ascending: true }),
  ]) as [{ item_kind: string; item_id: string; stage: string; user_id: string }[], { data: { id: string; full_name: string; role: string | null; company_side: string | null }[] | null }];
  // Card task pick lists split by company side (Team → company side, else the role's default).
  const boardUsers = (allUsers ?? []).map(u => ({
    id: u.id, full_name: u.full_name, role: u.role,
    side: ((u.company_side === 't_lines' || u.company_side === 'trust_lines') ? u.company_side : defaultCompanySideForRole(u.role)) as 't_lines' | 'trust_lines' | null,
  }));
  const assigneeOf = new Map(assignRows.map(a => [`${a.item_kind}:${a.item_id}:${a.stage}`, a.user_id]));
  // The T-Lines PM looks after the card's account, not one stage: when the card has none set for
  // the stage it is in now, the one set in another stage stays, else our project's T-Lines PM
  // (projects.tlines_pm_id) for the same project number.
  const tlinesAnyStage = new Map<string, string>();
  for (const a of assignRows) if (a.stage.endsWith(':tlines_pm')) tlinesAnyStage.set(`${a.item_kind}:${a.item_id}`, a.user_id);
  const tlinesByNo = new Map<string, string>();
  for (const pr of (projectRows ?? []) as { code: string; tlines_pm_id: string | null }[]) {
    const no = projectNumber(pr.code);
    if (no && pr.tlines_pm_id && !tlinesByNo.has(no)) tlinesByNo.set(no, pr.tlines_pm_id);
  }
  // …and the T-Lines PM set on a Trust / deal card with that number, so every card of one project
  // (Trust, deal, installation) shows the same PM.
  for (const p of trustProjects) {
    const no = projectNumber(p.projectNo), pm = tlinesAnyStage.get(`trust:${p.id}`);
    if (no && pm && !tlinesByNo.has(no)) tlinesByNo.set(no, pm);
  }
  for (const o of opportunities) {
    const no = projectNumber(o.projectNo), pm = tlinesAnyStage.get(`${o.kind}:${o.id}`);
    if (no && pm && !tlinesByNo.has(no)) tlinesByNo.set(no, pm);
  }
  // Two people per card per stage: the Trust PM (plain stage) and the T-Lines PM ("<stage>:tlines_pm").
  const assignFor = (kind: string, id: string, stage: string, label: string, projectNo?: string | null) => ({
    kind, stage, label,
    userId: assigneeOf.get(`${kind}:${id}:${stage}`) ?? null,
    tlinesUserId: assigneeOf.get(`${kind}:${id}:${stage}:tlines_pm`) ?? tlinesAnyStage.get(`${kind}:${id}`)
      ?? tlinesByNo.get(projectNumber(projectNo) ?? '') ?? null,
  });
  // The popup's PO + PF / Production / Shipping tabs: the Trust types of the card's project number.
  // tlines_pm never receives PF fields (AGENTS.md §2): the cards' Trust types go out without the
  // PF code / PF sign status. Stages were already worked out from the full data above.
  const noPf = NO_PF_ROLES.has(userRole);
  // (Partial shipped: a PF-blind person picks rows by an opaque token, never the PF-code key.)
  const cardItems = (items: TrustItem[] | null | undefined, projectNo: string): TrustItem[] =>
    (items ?? []).map(i => (noPf ? { ...i, pfCode: null, pfSignStatus: null, key: i.key ? rowToken(projectNo, i.key) : undefined } : i));
  // Keyed rows (partialShip withItemKeys): every card of the number can mark part of it shipped.
  const trustByNo = new Map(trustProjects.map(p => [p.projectNo, cardItems(withItemKeys(p.items), p.projectNo)]));
  // A Trust System card only has a number: its company is that of our project / deal with the
  // same number (project: service_line or code prefix; deal: ClickUp Industry or code prefix).
  // Any deal with the number first (closed ones included), then an open deal, then our project wins.
  const companyByNo = new Map<string, string>(anyDealCompanyByNo);
  for (const o of opportunities) {
    const c = serviceLineFromIndustry(o.industry) ?? serviceLineFromCode(o.projectCode);
    if (o.projectNo && c) companyByNo.set(o.projectNo, c);
  }
  for (const p of (projectRows ?? []) as { code: string; service_line: string | null }[]) {
    const no = projectNumber(p.code);
    const c = p.service_line && SERVICE_LINE_VALUES.includes(p.service_line) ? p.service_line : serviceLineFromCode(p.code);
    if (no && c) companyByNo.set(no, c);
  }
  // "Deal Closed" filter: the date our project's deal closed, for every card of that number.
  const closedByNo = new Map<string, string>();
  for (const pr of (projectRows ?? []) as { code: string; closed_deal_date: string | null }[]) {
    const no = projectNumber(pr.code);
    if (no && pr.closed_deal_date && !closedByNo.has(no)) closedByNo.set(no, pr.closed_deal_date.slice(0, 10));
  }
  const trustToday = new Date().toISOString().slice(0, 10);
  // The installation plan (read above, with the first round).
  const planRows = await planRowsP;
  const onSite = typesOnSite(planRows, trustProjects.map(p => p.projectNo));
  // Part of a project shipped before the rest (181): those rows get their own card, put on the
  // board after the PM stage moves (below) so a move never drops it.
  const partials = await partialsP;
  // whole = the project as one card again (every row), used once the rest has shipped too.
  const partCards: { region: string; stage: 'partial_shipped' | 'ready'; item: BoardCardItem; restId: string; whole: BoardCardItem }[] = [];
  const withRows = <T extends TrustProject>(p: T, rows: TrustItem[]): T =>
    ({ ...p, items: rows, types: [...new Set(rows.map(i => i.type).filter((t): t is string => !!t))] });
  const allTrustCards = trustProjects.flatMap(raw0 => {
    // Every row keyed once, on the full list (the partial shipment remembers rows by key).
    const raw = { ...raw0, items: withItemKeys(raw0.items) };
    // Types at installation leave this card; when all of them are there, the card goes.
    const site = siteFor(onSite, raw.projectNo);
    const left = itemsLeft(raw.items, site);
    if (site && (site.all || ((raw.items ?? []).length > 0 && left.length === 0))) return [];
    const p0 = site ? withRows(raw, left) : raw;
    const ship = partials.get(raw.projectNo.toUpperCase());
    const split = ship ? splitShipped(p0.items ?? [], ship.items) : null;
    const partial = !!ship && !!split && split.part.length > 0 && split.rest.length > 0;
    const p = partial ? withRows(p0, split!.rest) : p0;
    const e = classifyTrustProject(p, trustToday);
    const brand = dealNames.forCard(p.projectNo, p.address);
    const item: BoardCardItem = {
      id: p.id, kind: 'trust',
      badgeTop: `#${p.projectNo}`, badgeBottom: '',
      title: brand ?? p.name,
      subtitle: p.address,
      account: accountOf(brand ?? p.name, undefined, undefined, [p.name]),
      // By the number the company list uses ("13P" → "13"), as the Company API looks it up.
      company: companyByNo.get(projectNumber(p.projectNo) ?? p.projectNo) ?? null,
      category: (p.types ?? []).map(typeLabel).filter(Boolean).join(', ') || null,
      pmName: null, pmLabel: '',
      assign: assignFor('trust', p.id, e.stage, `#${p.projectNo}`, p.projectNo),
      onHold: e.onHold,
      holdReason: e.onHold ? 'Every type of this project is on hold in the Trust System (HOLD_T / HOLD_PM). It moves again when a type is released there.' : null,
      dateISO: e.dateISO,
      dateLabel: fmtDate(e.dateISO),
      href: '',
      // The Technical note lists PF codes: never for tlines_pm.
      note: noPf ? null : e.note,
      statuses: typeStatuses(p),
      statusChips: typeStatusChips(p),
      projectNo: p.projectNo,
      trustItems: cardItems(p.items, p.projectNo),
      closedISO: closedByNo.get(projectNumber(p.projectNo) ?? '') ?? null,
      period: trustPeriod(p),
      source: 'Trust System (read live on every page load)',
    };
    if (partial) {
      const info: PartialInfo = { role: 'rest', shipmentId: ship.id, shippedOn: ship.shippedOn, arrivedOn: ship.arrivedOn, twinId: ship.id };
      item.partial = info;
      // The rows that left stay on this card too, marked: shown in another colour in its window, and
      // left out of its stage and lateness (the card's stage was worked out from the rest above).
      const sentKeys = new Set(split!.part.map(i => i.key));
      item.trustItems = cardItems((p0.items ?? []).map(i => (i.key && sentKeys.has(i.key) ? { ...i, sentEarly: true } : i)), p.projectNo);
      // The shipped rows' card: Partial Shipped, then Ready For Installation once they arrived.
      const part = withRows(p0, split!.part);
      const stage = ship.arrivedOn ? 'ready' as const : 'partial_shipped' as const;
      const date = ship.arrivedOn ?? ship.shippedOn;
      const wholeStage = ship.arrivedOn ? 'ready' : 'shipped';
      const whole: BoardCardItem = {
        ...item,
        partial: undefined,
        category: (p0.types ?? []).map(typeLabel).filter(Boolean).join(', ') || null,
        assign: assignFor('trust', p.id, wholeStage, `#${p.projectNo}`, p.projectNo),
        statuses: typeStatuses(p0),
        statusChips: typeStatusChips(p0),
        trustItems: cardItems(p0.items, p.projectNo),
        ...(ship.arrivedOn ? { dateISO: ship.arrivedOn, dateLabel: fmtDate(ship.arrivedOn) } : {}),
        source: 'Trust System — partly shipped first, now everything has shipped (one card again)',
      };
      partCards.push({ region: p.bucket, stage, restId: p.id, whole, item: {
        ...item,
        id: ship.id,
        category: (part.types ?? []).map(typeLabel).filter(Boolean).join(', ') || null,
        assign: assignFor('trust', ship.id, stage, `#${p.projectNo}`, p.projectNo),
        onHold: false, holdReason: null,
        dateISO: date, dateLabel: fmtDate(date),
        note: null,
        statuses: typeStatuses(part),
        statusChips: typeStatusChips(part),
        trustItems: cardItems(part.items, p.projectNo),
        source: ship.arrivedOn ? 'Partial shipment — arrived (Dashboard → Partial shipped)' : 'Partial shipment (Dashboard → Partial shipped)',
        partial: { ...info, role: 'part', twinId: p.id },
      } });
    }
    return [{ region: p.bucket, stage: e.stage, item, createdAt: p.createdAt }];
  });
  const trustCards = allTrustCards.filter(c => regionCodes.includes(c.region));

  // ── Trust Lines dashboard: every branch's Trust System projects by production stage ──────
  if (view === 'trust') {
    const weekAgoIso = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    // The card's date tiles: "To Trust" = the day its number was opened in the Trust System;
    // "Step since" = the start of its latest spell in this stage (daily history), else the day the
    // stage was set on the board.
    const [spells, stageOverrides] = await Promise.all([loadStageSpells(admin), loadStageOverrides(admin)]);
    const openedByNo = new Map<string, string>();
    for (const tp of trustProjects) {
      const no = projectNumber(tp.projectNo), day = tp.createdAt?.slice(0, 10);
      if (no && day && (!openedByNo.has(no) || day < openedByNo.get(no)!)) openedByNo.set(no, day);
    }
    const datedCards = allTrustCards.map(c => {
      const no = c.item.projectNo ? projectNumber(c.item.projectNo) : null;
      const spell = (spells[`${c.item.kind}:${c.item.id}`] ?? []).filter(sp => sp.stage === c.stage).map(sp => sp.from).sort().at(-1) ?? null;
      const o = no ? stageOverrides.get(no) : undefined;
      const set = o && o.stage === c.stage ? o.setAt.slice(0, 10) : null;
      const since = spell && set ? (spell > set ? spell : set) : spell ?? set;
      return { ...c, item: { ...c.item, trustSince: no ? openedByNo.get(no) ?? null : null, stageSince: since } };
    });
    const t0 = trustDashboard({ projects: trustProjects, cards: datedCards, weekAgo: weekAgoIso });
    // The Trust Lines side gets no T-Lines PM on the cards (lib/dashboard/tlinesBoundary) — not sent at all.
    const hideTlines = hidesTlinesData(userRole, side);
    const t = !hideTlines ? t0 : {
      ...t0,
      columns: t0.columns.map(c => ({ ...c, sections: c.sections.map(s => ({ ...s, items: s.items.map(i => ({
        ...i,
        assign: i.assign && { ...i.assign, tlinesUserId: null },
        tlinesPmId: null,
        ...(/t[\s-]?lines pm/i.test(i.pmLabel) ? { pmName: null } : {}),
      })) })) })),
    };
    // A Trust Lines PM sees the board in columns by Trust Lines PM: themselves first, then the others.
    const lockedPms = userRole === 'trustlines_pm'
      ? { always: (allUsers ?? []).filter(u => u.role === 'trustlines_pm').map(u => u.id), first: user.id }
      : undefined;
    return (
      <BranchBoard
        accounts
        hideTlines={hideTlines}
        lockedPms={lockedPms}
        countTiles={false}
        heading="Trust Lines Board"
        subheading="Every branch's projects in the Trust System, by production stage."
        columns={t.columns}
        assignees={[]}
        canEdit={false}
        canCreateTask={false}
        trustError={trust.error}
        users={boardUsers}
      meId={user.id}
        canAssign={mayAssign}
        canEditTrustTasks={KEY_CLIENT_ADMIN_ROLES.includes(userRole)}
        layout={layout}
        top={isDashboard
          ? <div key="top-summary"><LiveRefresh name="tlines-pm" tables={['documents', 'document_approvals', 'projects', 'opportunities']} /><DailyOverview fullName={profile?.full_name ?? ''} role={userRole} />{alertsStrip}</div>
          : <div key="top-summary"><LiveRefresh name="tlines-pm" tables={['documents', 'document_approvals', 'projects', 'opportunities']} /><TopSummaryRow fullName={profile?.full_name ?? ''} role={userRole} kpis={t.kpis} /></div>}
        // One row of small tiles in the board's KPI grid (the T-Lines count tiles are off here).
        kpis={isDashboard ? (
          <>
            {t.kpis.map((k, i) => {
              const Icon = TILE_ICON[k.key];
              const tone = TILE_TONES[i % TILE_TONES.length];
              return <StatTile key={k.key} compact label={k.label} value={k.value} icon={<Icon strokeWidth={1.5} />} sub="Trust System, every branch" badge={k.badge} href={k.href} {...tone} />;
            })}
          </>
        ) : undefined}
      />
    );
  }

  const trustItems = (region: string, stage: TrustStage) =>
    trustCards.filter(c => c.region === region && c.stage === stage).map(c => c.item);

  type ProjectRow = {
    id: string; code: string; name: string; current_stage: string; region: string | null;
    site_location: string | null; est_delivery_date: string | null; closed_deal_date: string | null;
    created_at: string; categories: string[] | null; tlines_pm_id: string | null;
    service_line: string | null;
    half_year?: number | null; half_of_year?: string | null;
  };

  const projects = (projectRows ?? []) as ProjectRow[];

  // Installation / Completed rows: the installation plan (installations, migration 142), read only
  // for people allowed to open it (page.installation, same switch as /api/installations). A
  // tlines_pm additionally sees only the installs of their own projects. Missing table → empty.
  let installRows: InstallRow[] = [];
  // "Dashboard only" people (migration 168) get no link out to the Installations page.
  const rolePerms = myPerms;
  const mayOpenInstallations = pageAllowed(userRole, rolePerms, 'page.installation');
  const maySetInstallDate = mayOpenInstallations && canEditInstallations(userRole, rolePerms);
  if (regionCodes.length > 0 && mayOpenInstallations) {
    installRows = planRows;
    // Their "Assign to" (Trust PM / T-Lines PM per stage: installation, completed), stored like
    // the Trust cards' under item_kind 'trust' with the installation's id.
    const installAssign = await fetchInChunks(installRows.map(i => i.id), chunk => admin.from('board_assignees')
      .select('item_kind, item_id, stage, user_id').eq('item_kind', 'trust').in('item_id', chunk))
      .catch(() => []) as { item_kind: string; item_id: string; stage: string; user_id: string }[];
    for (const a of installAssign) {
      assigneeOf.set(`${a.item_kind}:${a.item_id}:${a.stage}`, a.user_id);
      if (a.stage.endsWith(':tlines_pm')) tlinesAnyStage.set(`${a.item_kind}:${a.item_id}`, a.user_id);
    }
  }
  // Same rule the daily stage history uses (lib/board/stageHistory).
  const isInstalling = (i: InstallRow) => installingOn(i, trustToday);
  const COMPLETED_PER_COLUMN = 50;

  const pmIds = [...new Set([
    ...projects.map(p => p.tlines_pm_id),
    ...opportunities.map(o => o.ownerId),
  ].filter(Boolean))] as string[];
  const prospectIds = [...new Set(opportunities.map(o => o.prospectId))];
  const [pmRows, locationRows, holdRows] = await Promise.all([
    fetchInChunks(pmIds, chunk => admin.from('profiles').select('id, full_name').in('id', chunk)),
    fetchInChunks(prospectIds, chunk => admin.from('prospect_locations').select('prospect_id, city, state').in('prospect_id', chunk).order('created_at', { ascending: true })),
    // A project is "On Hold" when one of its types is: same HOLD statuses as lib/dashboard/myDay.ts.
    fetchInChunks(projects.map(p => p.id), chunk => admin.from('production_items')
      .select('project_id').eq('source', 'project').in('status', ['HOLD_T', 'HOLD_PM']).is('deleted_at', null).in('project_id', chunk)),
  ]) as [
    { id: string; full_name: string }[],
    { prospect_id: string; city: string | null; state: string | null }[],
    { project_id: string }[],
  ];
  const pmNames = new Map(pmRows.map(p => [p.id, p.full_name]));
  const heldProjects = new Set(holdRows.map(h => h.project_id));
  const prospectPlace = new Map<string, string>();
  for (const l of locationRows) {
    const place = [l.city, l.state].filter(Boolean).join(', ');
    if (place && !prospectPlace.has(l.prospect_id)) prospectPlace.set(l.prospect_id, place);
  }

  const allColumns: BoardColumn[] = visibleRegions.map(r => {
    const regionProjects = projects.filter(p => p.region === r.code);
    // Like the PROJECTS PROGRESS sheet: grouped by client (A–Z), newest first within a client.
    const regionOpportunities = opportunities.filter(o => o.region === r.code && !trustNos.has(projectNumber(o.projectNo) ?? ''))
      .sort((a, b) => a.client.localeCompare(b.client) || b.createdAt.localeCompare(a.createdAt));

    const toDealCard = (o: ClientOpportunityRow): BoardCardItem => {
      // Badge = the sheet's project number ("#507"); deals without one keep their code / "OP".
      const [top, bottom] = o.projectNo ? [`#${o.projectNo}`, ''] : opportunityBadge(o.projectCode);
      // ClickUp's "date created" when imported (when it became an opportunity there), else ours.
      const becameOpportunityDate = o.createdAt.slice(0, 10);
      return {
        id: o.id, kind: 'opportunity',
        badgeTop: top, badgeBottom: bottom,
        title: dealNames.forDeal(o.kind, o.id) ?? o.client,
        subtitle: o.site || (prospectPlace.get(o.prospectId) ?? null),
        account: accountOf(o.client, o.keyClientId || undefined, o.isClient ? o.client : undefined),
        // Which of our companies: ClickUp's "Industry", else the code prefix ("STSE507").
        company: serviceLineFromIndustry(o.industry) ?? serviceLineFromCode(o.projectCode),
        category: categoryLabel(o.projectTypes.length ? o.projectTypes : o.projectTypeRaw ? [o.projectTypeRaw] : null),
        pmName: o.ownerId ? pmNames.get(o.ownerId) ?? null : null,
        pmLabel: o.ownerIsSales ? 'Sales Owner' : 'Marketing Owner',
        assign: assignFor(o.kind, o.id, 'opportunity', o.projectNo ? `#${o.projectNo}` : o.site, o.projectNo),
        onHold: o.stage === 'on_hold',
        holdReason: o.stage === 'on_hold'
          ? `The Sales deal’s own Stage is On Hold${o.stageLabel ? ` (ClickUp status: ${o.stageLabel})` : ''}. Change it on the deal: open the card → ${o.kind === 'potential' ? 'Potential → Open potential' : 'Opportunity → Open opportunity'} → Stage.`
          : null,
        dateISO: becameOpportunityDate,
        dateLabel: fmtDate(becameOpportunityDate),
        href: quickViewLink(o.kind, o.id),
        statuses: o.stageLabel ? [o.stageLabel] : [],
        projectNo: o.projectNo,
        trustItems: o.projectNo ? trustByNo.get(o.projectNo) ?? null : null,
        closedISO: closedByNo.get(projectNumber(o.projectNo) ?? '') ?? null,
        source: 'Sales deal (ClickUp nightly sync / edited in the app)',
      };
    };
    const opportunityItems = regionOpportunities.filter(o => o.boardStage !== 'active_opportunity').map(toDealCard);
    const activeOpportunityItems = regionOpportunities.filter(o => o.boardStage === 'active_opportunity').map(toDealCard);

    const toCardItem = (p: ProjectRow): BoardCardItem => {
      const [top, bottom] = projectBadge(p.code);
      const date = p.est_delivery_date ?? p.closed_deal_date;
      const no = projectNumber(p.code);
      const name = dealNames.forCard(no, p.site_location, p.id) ?? p.name;
      return {
        projectNo: no,
        trustItems: no ? trustByNo.get(no) ?? null : null,
        id: p.id, kind: 'project', badgeTop: top, badgeBottom: bottom,
        title: name,
        subtitle: p.site_location,
        account: accountOf(name, undefined, undefined, [p.name, no ? trustNameByNo.get(no) : null]),
        // Which of our companies (Store Maker / Premium / Design Build): set on the project, else its code.
        company: p.service_line && SERVICE_LINE_VALUES.includes(p.service_line) ? p.service_line : serviceLineFromCode(p.code),
        onHold: heldProjects.has(p.id),
        holdReason: heldProjects.has(p.id) ? 'Its production rows are on hold (PO hold on the project page).' : null,
        category: categoryLabel(p.categories),
        pmName: p.tlines_pm_id ? pmNames.get(p.tlines_pm_id) ?? null : null,
        tlinesPmId: p.tlines_pm_id,
        pmLabel: 'T Lines PM',
        dateISO: date,
        dateLabel: fmtDate(date),
        href: `/projects/${p.id}`,
        closedISO: p.closed_deal_date?.slice(0, 10) ?? null,
        // Synced from the Trust System (projects.half_year / half_of_year), else typed in on the board.
        period: trustPeriod({ halfYear: p.half_year, halfOfYear: p.half_of_year }),
        source: 'Our project, marked delivered',
      };
    };

    // Installation plan rows of this branch (installations.branch = NE / SE / NW / CVW).
    const regionInstalls = installRows.filter(i => i.branch === r.dropboxShort && !!i.project_no);
    const installingRows = regionInstalls.filter(isInstalling);
    const completedRows = regionInstalls.filter(i => i.status === 'Completed');
    // The plan writes numbers its own way ("#480 STG 1", "#408M"): match on the digits.
    const installNos = new Set([...installingRows, ...completedRows].map(i => projectNumber(i.project_no)));
    // A card per install, opened like a Trust card (the popup gathers everything by number).
    const toInstallCard = (i: InstallRow): BoardCardItem => {
      // Badge: the plan's number without its own "#" (the badge adds one); lookups: the digits.
      const label = (i.project_no as string).replace(/^#+\s*/, '');
      const no = projectNumber(label) ?? label;
      const name = dealNames.forCard(no, i.city_state) ?? i.project_name ?? `#${no}`;
      const date = i.planned_finish ?? i.planned_start;
      return {
        id: i.id, kind: 'trust',
        badgeTop: `#${label}`, badgeBottom: '',
        title: name,
        subtitle: i.city_state,
        account: accountOf(name, undefined, undefined, [i.project_name, trustNameByNo.get(no)]),
        company: companyByNo.get(no) ?? null,
        category: i.types?.length ? i.types.map(typeLabel).filter(Boolean).join(', ') : i.scope,
        pmName: i.pm_name, pmLabel: 'PM',
        // Trust PM / T-Lines PM like every other card; the T-Lines PM falls back to the one set
        // in the other stage, else the project number's.
        assign: assignFor('trust', i.id, i.status === 'Completed' ? 'completed' : 'installation', `#${label}`, no),
        onHold: i.status === 'On Hold',
        holdReason: i.status === 'On Hold' ? 'The installation plan marks this install On Hold — change it on the Installations page.' : null,
        dateISO: date,
        dateLabel: fmtDate(date),
        href: '',
        note: i.blockers,
        statuses: i.status ? [i.status] : [],
        projectNo: no,
        // Only the types this installation covers (all of them when it names none).
        // Its own Trust project when the plan uses the exact number ("417-STG2"), else by digits.
        trustItems: trustByNo.has(label) || trustByNo.has(no) ? itemsOf(trustByNo.get(label) ?? trustByNo.get(no), i.types) : null,
        closedISO: closedByNo.get(no) ?? null,
        period: trustPeriodByNo.get(label.toUpperCase()) ?? trustPeriodByNo.get(no) ?? null,
        source: 'Installation plan (T-Lines PM → Installation)',
      };
    };

    // Opened here (Projects → New project) and not in the Trust System yet: it starts on the
    // T-Lines side. Moving it to Finalization / Technical opens it in the Trust System
    // (lib/board/handover). Not shown while the Trust System can't be read (could be a known job).
    const newProjectItems = !allTrustNos ? [] : regionProjects
      .filter(p => {
        const no = projectNumber(p.code);
        return p.current_stage !== 'delivered' && !!no && !allTrustNos.has(no) && !dealNos.has(no);
      })
      .map(p => ({ ...toCardItem(p), source: 'Our project — not in the Trust System yet (move it to Finalization to open it there)' }));

    // A delivered project whose install has started / finished sits in Installation / Completed.
    const readyItems        = regionProjects
      .filter(p => p.current_stage === 'delivered' && !installNos.has(projectNumber(p.code)))
      .map(toCardItem);

    // Newest date first within each section, undated cards pushed to the end (never dropped).
    const byDate = (a: BoardCardItem, b: BoardCardItem) =>
      a.dateISO && b.dateISO ? b.dateISO.localeCompare(a.dateISO) : a.dateISO ? -1 : b.dateISO ? 1 : 0;

    const itemsByKey: Record<string, BoardCardItem[]> = {
      opportunity:   [...opportunityItems, ...newProjectItems.sort(byDate)],   // deals in client order, then new projects
      active_opportunity: activeOpportunityItems,   // open deals of customers with a closed deal (200), client order
      finalization:  trustItems(r.code, 'finalization').sort(byDate),
      technical:     trustItems(r.code, 'technical').sort(byDate),
      to_production: trustItems(r.code, 'to_production').sort(byDate),
      in_production: trustItems(r.code, 'in_production').sort(byDate),
      partial_shipped: [],   // filled after the stage moves (partCards)
      shipped:       trustItems(r.code, 'shipped').sort(byDate),
      ready:         [...readyItems].sort(byDate),
      installation:  installingRows.map(toInstallCard).sort(byDate),
      // Newest finished first, capped so the column stays bounded as the plan grows.
      completed:     completedRows.map(toInstallCard).sort(byDate).slice(0, COMPLETED_PER_COLUMN),
    };

    const sections: BoardSection[] = SECTION_DEFS.map(def => ({
      key: def.key, label: def.label, accent: def.accent, bg: def.bg, solid: def.solid,
      items: itemsByKey[def.key],
      emptyLabel: 'No Active Projects',
    }));

    return {
      regionCode: r.code, name: r.label,
      logoSrc: regionLogoByCode(r.dropboxShort),
      logoCode: r.dropboxShort,
      headerColor: HEADER_COLORS[r.code] ?? HEADER_COLORS.TLINES_NE,
      accountAltColor: ACCOUNT_ALT_COLORS[r.code] ?? ACCOUNT_ALT_COLORS.TLINES_NE,
      sections,
    };
  });

  // A T-Lines PM sees only the cards they are the T-Lines PM of — every stage, installation and
  // completed included (they own the job end to end). Done here, on the server, not in the browser.
  // A PM's own stage for a project (board_stage_overrides, 166) wins over the worked-out one. A
  // placed project with no card at all (a won deal the Trust System doesn't know — older jobs, CVW)
  // gets one from its deal, so it shows where the PM put it.
  const overrides = await later!.overrides;
  const onBoardNos = new Set(allColumns.flatMap(c => c.sections.flatMap(s => s.items.map(i => i.projectNo).filter(Boolean))) as string[]);
  const unplaced = [...overrides.keys()].filter(no => !onBoardNos.has(no));
  const extra = new Map<string, { col: number; item: BoardCardItem }>();
  if (unplaced.length) {
    type DealRow = { id: string; brand: string | null; title: string | null; region: string | null; external_project_code: string | null; industry_raw: string | null; external_created_at: string | null; created_at: string };
    const pattern = unplaced.map(no => `external_project_code.ilike.*${no}*`).join(',');
    const cols = 'id, brand, title, region, external_project_code, industry_raw, external_created_at, created_at';
    const [o, pt] = await Promise.all([
      admin.from('opportunities').select(cols).or(pattern).is('deleted_at', null).limit(200),
      admin.from('prospect_potentials').select(cols).or(pattern).is('deleted_at', null).limit(200),
    ]) as unknown as [{ data: DealRow[] | null }, { data: DealRow[] | null }];
    const deals = [...(o.data ?? []).map(d => ({ ...d, kind: 'opportunity' as const })), ...(pt.data ?? []).map(d => ({ ...d, kind: 'potential' as const }))];
    // These cards are not among the ones whose "Assign to" was read above (open deals, Trust projects):
    // read theirs too, or a PM's pick looks gone after a reload.
    const placedAssign = await fetchInChunks(deals.map(d => d.id), chunk => admin.from('board_assignees')
      .select('item_kind, item_id, stage, user_id').in('item_id', chunk))
      .catch(() => []) as { item_kind: string; item_id: string; stage: string; user_id: string }[];
    for (const a of placedAssign) {
      assigneeOf.set(`${a.item_kind}:${a.item_id}:${a.stage}`, a.user_id);
      if (a.stage.endsWith(':tlines_pm')) tlinesAnyStage.set(`${a.item_kind}:${a.item_id}`, a.user_id);
    }
    for (const no of unplaced) {
      // A Potential placed in Clients Opportunity stays off the board, like the open ones above.
      const d = deals.find(x => projectNumber(x.external_project_code) === no && x.region
        && !(x.kind === 'potential' && overrides.get(no)?.stage === 'opportunity'));
      const col = d ? allColumns.findIndex(c => c.regionCode === d.region) : -1;
      if (!d || col < 0) continue;
      const date = (d.external_created_at ?? d.created_at).slice(0, 10);
      const title = d.brand || d.title || `#${no}`;
      extra.set(no, { col, item: {
        id: d.id, kind: 'opportunity', badgeTop: `#${no}`, badgeBottom: '',
        title, subtitle: d.title, account: accountOf(title),
        company: serviceLineFromIndustry(d.industry_raw) ?? serviceLineFromCode(d.external_project_code),
        category: null, pmName: null, pmLabel: 'T Lines PM',
        assign: assignFor(d.kind, d.id, overrides.get(no)!.stage, `#${no}`, no),
        onHold: false, dateISO: date, dateLabel: fmtDate(date), href: quickViewLink(d.kind, d.id),
        projectNo: no, trustItems: trustByNo.get(no) ?? null, closedISO: closedByNo.get(no) ?? null,
        source: 'Its Sales deal — no system puts it on the board, a PM placed it',
      } });
    }
  }
  const moved = applyStageOverrides(allColumns, overrides, extra);
  // The partial shipments' own cards, then each part told where its twin is. When the rest has
  // shipped too (its card is in Shipped), nothing is asked: the project is one card again, where
  // the shipped part is — Ready For Installation once it arrived, else Shipped.
  const restAt = new Map<string, string>();
  for (const c of moved) for (const s of c.sections) for (const i of s.items) if (i.partial?.role === 'rest') restAt.set(i.id, s.key);
  // Shipped or past it (a PM may have moved it on): the later of the two parts' places wins.
  const AFTER_SHIP = ['shipped', 'ready', 'installation', 'completed'];
  const joined = new Set(partCards.filter(pc => AFTER_SHIP.includes(restAt.get(pc.restId) ?? '')).map(pc => pc.restId));
  const placeOf = (pc: (typeof partCards)[number]) => {
    if (!joined.has(pc.restId)) return pc.stage;
    const part = pc.stage === 'ready' ? 'ready' : 'shipped';
    const rest = restAt.get(pc.restId)!;
    return AFTER_SHIP.indexOf(rest) > AFTER_SHIP.indexOf(part) ? rest : part;
  };
  const withParts = moved.map(c => ({ ...c, sections: c.sections.map(s => {
    const items = s.items.filter(i => !(i.partial?.role === 'rest' && joined.has(i.id)));
    const add = partCards.filter(pc => pc.region === c.regionCode && placeOf(pc) === s.key).map(pc => (joined.has(pc.restId) ? pc.whole : pc.item));
    return add.length || items.length !== s.items.length ? { ...s, items: [...add, ...items] } : s;
  }) }));
  const whereIs = new Map<string, { key: string; label: string }>();
  for (const c of withParts) for (const s of c.sections) for (const i of s.items) if (i.partial) whereIs.set(i.id, { key: s.key, label: s.label });
  const placed = withParts.map(c => ({ ...c, sections: c.sections.map(s => ({ ...s, items: s.items.map(i => {
    if (!i.partial) return i;
    const twin = whereIs.get(i.partial.twinId);
    return { ...i, partial: { ...i.partial, twinStage: twin?.key, twinStageLabel: twin?.label } };
  }) })) }));
  // Every card's installation date: the installation plan's planned start for its number (the first
  // row not completed) — the same date T-Lines PM → Installation shows.
  const installDateByNo = new Map<string, string | null>();
  for (const i of [...installRows].sort((a, b) => Number(a.status === 'Completed') - Number(b.status === 'Completed') || String(a.planned_start ?? '9').localeCompare(String(b.planned_start ?? '9')))) {
    const no = projectNumber(String(i.project_no ?? '').replace(/^#+\s*/, ''));
    if (no && !installDateByNo.has(no)) installDateByNo.set(no, i.planned_start);
  }
  // When each number went to Trust Lines: the day it was opened in the Trust System (its earliest
  // project there, by digits — "417-STG2" counts as 417).
  const trustSinceByNo = new Map<string, string>();
  for (const tp of trustProjects) {
    const no = projectNumber(tp.projectNo);
    const day = tp.createdAt?.slice(0, 10);
    if (no && day && (!trustSinceByNo.has(no) || day < trustSinceByNo.get(no)!)) trustSinceByNo.set(no, day);
  }
  // Sales deals put on the board as their own card (board_deal_placements, 197): one card per job —
  // "12P-R" and "12P-W-ST2" are two cards — in the stage picked, standing for the Trust projects and
  // installation plan rows it was linked to (their own cards leave). Added after the number-based
  // moves above, so an override of the same digits never merges them.
  const placements = (await later!.placements).list.filter(p => p.decision === 'placed' && p.code && p.stage);
  let withPlacements = placed;
  if (placements.length) {
    type PDeal = { id: string; brand: string | null; title: string | null; region: string | null; external_project_code: string | null; industry_raw: string | null; external_created_at: string | null; created_at: string };
    const cols = 'id, brand, title, region, external_project_code, industry_raw, external_created_at, created_at';
    const idsOf = (k: string) => placements.filter(p => p.dealKind === k).map(p => p.dealId);
    const [po, pp, pa] = await Promise.all([
      fetchInChunks(idsOf('opportunity'), chunk => admin.from('opportunities').select(cols).in('id', chunk).is('deleted_at', null)),
      fetchInChunks(idsOf('potential'), chunk => admin.from('prospect_potentials').select(cols).in('id', chunk).is('deleted_at', null)),
      // Their "Assign to": not among the cards read above.
      fetchInChunks(placements.map(p => p.dealId), chunk => admin.from('board_assignees').select('item_kind, item_id, stage, user_id').in('item_id', chunk)).catch(() => []),
    ]) as [PDeal[], PDeal[], { item_kind: string; item_id: string; stage: string; user_id: string }[]];
    for (const a of pa) {
      assigneeOf.set(`${a.item_kind}:${a.item_id}:${a.stage}`, a.user_id);
      if (a.stage.endsWith(':tlines_pm')) tlinesAnyStage.set(`${a.item_kind}:${a.item_id}`, a.user_id);
    }
    const dealOf = new Map([...po.map(d => [`opportunity:${d.id}`, d] as const), ...pp.map(d => [`potential:${d.id}`, d] as const)]);
    const installById = new Map(planRows.map(i => [i.id, i]));
    const trustByNoUpper = new Map([...trustByNo].map(([k, v]) => [k.toUpperCase(), v]));
    const cards: PlacedCard<BoardCardItem>[] = [];
    for (const pl of placements) {
      const d = dealOf.get(`${pl.dealKind}:${pl.dealId}`);
      const col = d ? placed.findIndex(c => c.regionCode === d.region) : -1;
      if (!d || col < 0) continue;
      const code = pl.code!, stage = pl.stage!;
      const ins = pl.installIds.map(id => installById.get(id)).filter((i): i is InstallRow => !!i);
      const rows = pl.trustProjectNos.flatMap(n => trustByNoUpper.get(n.toUpperCase()) ?? []);
      const installDate = ins.filter(i => i.status !== 'Completed').map(i => i.planned_start).filter((v): v is string => !!v).sort()[0] ?? null;
      const date = (d.external_created_at ?? d.created_at).slice(0, 10);
      const title = dealNames.forDeal(pl.dealKind, d.id) ?? d.brand ?? d.title ?? `#${code}`;
      const links = [...pl.trustProjectNos.map(n => `Trust ${n}`), ...ins.map(i => `plan ${i.project_no}`)];
      cards.push({ placement: pl, col, item: {
        id: d.id, kind: 'opportunity', badgeTop: `#${code}`, badgeBottom: '',
        title, subtitle: d.title, account: accountOf(title, undefined, undefined, [d.title]),
        company: serviceLineFromIndustry(d.industry_raw) ?? serviceLineFromCode(d.external_project_code),
        category: ins.flatMap(i => i.types ?? []).map(typeLabel).filter(Boolean).join(', ') || null,
        pmName: ins[0]?.pm_name ?? null, pmLabel: 'PM',
        assign: assignFor(pl.dealKind, d.id, stage, `#${code}`, code),
        onHold: ins.some(i => i.status === 'On Hold'), holdReason: ins.some(i => i.status === 'On Hold') ? 'The installation plan marks this install On Hold — change it on the Installations page.' : null,
        dateISO: date, dateLabel: fmtDate(date), href: quickViewLink(pl.dealKind, d.id),
        note: pl.note, statuses: [...new Set(ins.map(i => i.status).filter((s): s is string => !!s))],
        projectNo: code, trustItems: rows.length ? rows : null, installDate,
        closedISO: closedByNo.get(projectNumber(code) ?? '') ?? null,
        source: `Its Sales deal, put on the board as ${code}${links.length ? ` (stands for ${links.join(', ')})` : ''}`,
        placement: { id: pl.id, code },
        period: pl.trustProjectNos.map(n => trustPeriodByNo.get(n.toUpperCase())).find(Boolean) ?? null,
      } });
    }
    withPlacements = applyPlacements(placed, cards);
  }
  // Archived projects (board_archive, 175) leave the board: every card of the number.
  const archived = await later!.archived;
  // A card the Trust System gives no year: the one typed in on the board (198), if any.
  const cardYears = await later!.years;
  const placedColumns = withPlacements.map(c => ({ ...c, sections: c.sections.map(s => ({ ...s, items: s.items.filter(it => !archived.has(archiveKey(it))).map(it => ({
    ...it,
    period: it.period ?? cardYears.get(archiveKey(it)) ?? null,
    ...(it.projectNo ? { installDate: it.placement ? it.installDate ?? null : installDateByNo.get(it.projectNo) ?? null, regionCode: c.regionCode, trustSince: trustSinceByNo.get(projectNumber(it.projectNo) ?? it.projectNo) ?? null } : {}),
    // Its branch on the card, in the branch's board colour (stays when the columns are by PM).
    region: { short: c.logoCode ?? c.regionCode, color: c.headerColor },
  })) })) }));
  const columns = !ownOnly ? placedColumns : placedColumns.map(c => ({
    ...c,
    sections: c.sections.map(s => ({ ...s, items: s.items.filter(i => (i.assign?.tlinesUserId ?? i.tlinesPmId ?? null) === user.id) })),
  }));

  // Which step each card was in on past days (board_stage_spells, 157) — for the step + From / To
  // filter. Only the cards on this viewer's board go to the browser.
  const allSpells = await later!.spells;
  const stageSpells: Record<string, StageSpell[]> = {};
  for (const c of columns) for (const sec of c.sections) for (const i of sec.items) {
    const k = `${i.kind}:${i.id}`;
    if (allSpells[k]) stageSpells[k] = allSpells[k];
  }

  // Stage deadlines (board_timelines, 176): every card past Clients Opportunity gets its plan —
  // back from the installation date, or the standard times from Finalization when it is Priority.
  const timelineSettings = await later!.timeline;
  const planDay = utcToday();
  // The day the card entered Finalization; else the first day we saw it past Opportunity.
  const plannedFrom = (k: string): string | null => {
    const spells = allSpells[k] ?? [];
    const firstIn = (stages: string[]) => spells.filter(sp => stages.includes(sp.stage)).map(sp => sp.from).sort()[0] ?? null;
    return firstIn(['finalization']) ?? firstIn(PLANNED_STAGES);
  };
  // Since when the card is in its step now: the start of its latest spell in that step.
  const inStepSince = (k: string, stage: string): string | null =>
    (allSpells[k] ?? []).filter(sp => sp.stage === stage).map(sp => sp.from).sort().at(-1) ?? null;
  // A shipped part has no history of its own: it left / arrived on the shipment's dates and
  // started with its project.
// The history is written by the nightly cron, so a card put in a step today (stage picked on
  // New project, or moved on the board) has none yet: then the day its stage was set counts, and a
  // new project still in Clients Opportunity counts from the day it was opened.
  const overrideSince = (i: BoardCardItem, stage: string): string | null => {
    const no = i.projectNo ? projectNumber(i.projectNo) : null;
    const o = no ? overrides.get(no) : undefined;
    if (o && o.stage === stage) return o.setAt.slice(0, 10);
    if (i.kind === 'project' && stage === 'opportunity' && i.dateISO) return i.dateISO.slice(0, 10);
    return null;
  };
  const latest = (a: string | null, b: string | null) => (a && b ? (a > b ? a : b) : a ?? b);
  const sinceOf = (i: BoardCardItem, stage: string) => (i.partial?.role === 'part'
    ? (stage === 'ready' ? i.partial.arrivedOn : i.partial.shippedOn) ?? null
    : latest(inStepSince(`${i.kind}:${i.id}`, stage), overrideSince(i, stage)));
  const historyKey = (i: BoardCardItem) => (i.partial?.role === 'part' ? `${i.kind}:${i.partial.twinId}` : `${i.kind}:${i.id}`);
  const timedColumns = columns.map(c => ({
    ...c,
    sections: c.sections.map(s => (!PLANNED_STAGES.includes(s.key) ? { ...s, items: s.items.map(i => ({ ...i, stageSince: sinceOf(i, s.key) })) } : {
      ...s,
      items: s.items.map(i => ({
        ...i,
        stageSince: sinceOf(i, s.key),
        timeline: cardTimeline({
          stage: s.key, start: plannedFrom(historyKey(i)), installDate: i.installDate ?? null,
          stepSince: sinceOf(i, s.key),
          setting: timelineSettings.get(archiveKey(i)) ?? { priority: false, days: {} },
        }, planDay),
      })),
    })),
  }));

  const { data: marketingAssignees } = await later!.marketing;

  const canEditOpportunities = OPPORTUNITY_EDIT_ROLES.includes(userRole);

  // ── Active Projects / Approvals summary row ──────────────────────────────────────────
  // Reuses the same `projects` this board already fetched (region- and RLS-scoped) — no second query
  // for the count itself, same "active = not delivered" rule as the old dashboard.
  const today = new Date().toISOString().split('T')[0];
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const active = projects.filter(p => p.current_stage !== 'delivered');
  const activeCount = active.length;
  const overdueCount = active.filter(p => p.est_delivery_date && p.est_delivery_date < today).length;
  const newThisWeek = projects.filter(p => p.created_at >= weekAgo).length;

  const isApprovalsAdmin = ['ops_manager', 'general_manager'].includes(userRole);
  const projectIds = projects.map(p => p.id);
  let approvals: ApprovalSummaryItem[] = [];
  if (projectIds.length > 0) {
    let approvalsQuery = admin.from('document_approvals')
      .select('id, stage, doc_type, assigned_to, created_at, project_id')
      .eq('status', 'pending')
      .in('project_id', projectIds)
      .order('created_at', { ascending: true })
      .limit(20);
    if (!isApprovalsAdmin) approvalsQuery = approvalsQuery.eq('assigned_to', user.id);

    const { data: approvalRows } = await approvalsQuery as { data: {
      id: string; stage: number; doc_type: string; assigned_to: string | null; created_at: string; project_id: string;
    }[] | null };

    const projectMap = new Map(projects.map(p => [p.id, p]));
    approvals = (approvalRows ?? []).map(a => {
      const proj = projectMap.get(a.project_id);
      return {
        id: a.id, projectId: a.project_id,
        projectCode: proj?.code ?? '—', projectName: proj?.name ?? '—',
        docType: a.doc_type, stage: a.stage,
      };
    });
  }

  // Figma's "In Design" has no stage of its own, so it uses client_approval (the Technical row).
  const stageKpi = (key: KpiItem['key'], label: string, stages: string[]): KpiItem => {
    const rows = projects.filter(p => stages.includes(p.current_stage));
    const fresh = rows.filter(p => p.created_at >= weekAgo).length;
    return { key, label, value: rows.length, href: '/projects', badge: fresh > 0 ? `+${fresh} New` : undefined };
  };
  // The board's project rows come from the Trust System, so the counts do too (same visible
  // regions): Finalizing = Finalization, In Design = Technical / PO + PF, In Production = To
  // Production + Production In Progress + Shipped. Falls back to our own projects without Trust.
  const trustKpi = (key: KpiItem['key'], label: string, stages: TrustStage[]): KpiItem => {
    const rows = trustCards.filter(c => stages.includes(c.stage));
    const fresh = rows.filter(c => c.createdAt >= weekAgo).length;
    return { key, label, value: rows.length, href: '/dashboard', badge: fresh > 0 ? `+${fresh} New` : undefined };
  };
  const useTrust = trustCards.length > 0;
  const trustNew = trustCards.filter(c => c.createdAt >= weekAgo).length;
  const kpis: KpiItem[] = [
    useTrust
      ? { key: 'active', label: 'Active Projects', value: trustCards.length, href: '/dashboard', badge: trustNew > 0 ? `+${trustNew} New` : undefined }
      : {
          key: 'active', label: 'Active Projects', value: activeCount, href: '/projects',
          // Overdue is the more urgent signal; fall back to "new this week" when nothing is late.
          badge: overdueCount > 0 ? `${overdueCount} overdue` : newThisWeek > 0 ? `+${newThisWeek} New` : undefined,
        },
    useTrust ? trustKpi('design', 'In Design', ['technical']) : stageKpi('design', 'In Design', ['client_approval']),
    useTrust ? trustKpi('production', 'In Production', ['to_production', 'in_production', 'shipped']) : stageKpi('production', 'In Production', ['production']),
    useTrust ? trustKpi('finalizing', 'Finalizing', ['finalization']) : stageKpi('finalizing', 'Finalizing', ['closed_deal', 'finalization']),
    { key: 'approvals', label: 'Approvals', value: approvals.length, href: '/approvals', badge: approvals.length > 0 ? 'Pending' : undefined },
  ];

  // ── Dashboard layout: the project counts are counted in the board from the cards its filters
  // leave (BranchBoard COUNT_TILES). Only the one tile that isn't a card count comes from here:
  // Pending Approvals. No money on the dashboard, for anyone (payments live on /payments).
  let dashboardKpis: ReactNode;
  if (isDashboard) {
    dashboardKpis = <StatTile key="approvals" compact label="Pending Approvals" value={approvals.length} icon={<ClipboardPenLine strokeWidth={1.5} />} href="/approvals"
          sub={isApprovalsAdmin ? 'Waiting for a decision' : 'Waiting for you'} {...TILE_TONES[4]} />;
  }

  // ── Dashboard Gantt view ("View as Gantt chart", ?gantt=1) ──────────────────────────────────
  // Offered to the same people as the installation plan (page.installation — same switch as
  // /tlines-pm/installation and /api/installations). Its data is read only while it shows, so the
  // board's own render pays nothing. Rows: the plan's projects in the viewer's branches (a plan
  // row without a branch only when every branch is visible); dates only — no PF, vendor or money.
  let gantt: BoardGantt | undefined;
  if (isDashboard && mayOpenInstallations && regionCodes.length > 0) {
    const active = ganttParam;
    let data: DashboardGanttData | null = null;
    if (active) {
      const [{ data: planRows, error: planError }, { data: teamRows }, { data: projectRefs }] = await Promise.all([
        admin.from('installations').select('*').order('sort_order', { ascending: true }).limit(2000),
        admin.from('install_teams').select('*').order('sort_order', { ascending: true }).order('name'),
        admin.from('projects').select('id, code, closed_deal_date').is('deleted_at', null).limit(5000),
      ]) as [{ data: Installation[] | null; error: { code?: string; message: string } | null }, { data: InstallTeam[] | null }, { data: { id: string; code: string | null; closed_deal_date: string | null }[] | null }];
      if (planError) console.error('[dashboard] gantt: installation plan unavailable:', planError.message);
      const branches = new Set(visibleRegions.map(r => r.dropboxShort));
      const everyBranch = visibleRegions.length === REGIONS.length;
      const rows = (planRows ?? []).filter(r => !r.deleted_at && (r.branch ? branches.has(r.branch) : everyBranch));
      const stages = await loadGanttStageData(admin, rows, projectRefs ?? [], trustToday, trustProjects);
      data = {
        ...stages, rows, teams: teamRows ?? [], today: trustToday,
        error: planError ? (tableMissing(planError) ? 'The installation plan isn’t set up in the database yet (migration 142).' : 'The installation plan could not be loaded.') : null,
      };
    }
    gantt = { active, href: active ? '/dashboard' : '/dashboard?gantt=1', data };
  }

  // Projects start on the T-Lines side: "+ New project" in the heading (Roles page → "Open new projects").
  const newProjectHref = pageAllowed(userRole, rolePerms, PROJECT_OPEN_KEY) ? '/dashboard/new-project' : null;

  return (
    <BranchBoard
      accounts
      byPm
      newProjectHref={newProjectHref}
      headActions={prompts}
      gantt={gantt}
      layout={layout}
      kpis={dashboardKpis}
      columns={timedColumns}
      stageSpells={stageSpells}
      salesView={['sales_rep', 'sales_marketing_manager'].includes(userRole)}
      assignees={marketingAssignees ?? []}
      canEdit={canEditOpportunities}
      // A card's company is set once from here (only while it has none); changing it is done on the project.
      companyEdit={mayCompanyAny || userRole === 'tlines_pm' ? 'empty' : 'none'}
      canCreateTask={SALES_INTAKE_ROLES.includes(userRole)}
      trustError={trust.error}
      users={boardUsers}
      meId={user.id}
      canAssign={mayAssign}
      canEditTrustTasks={KEY_CLIENT_ADMIN_ROLES.includes(userRole)}
      canSetStage={KEY_CLIENT_ADMIN_ROLES.includes(userRole) || ['tlines_pm', 'trustlines_pm', 'project_manager'].includes(userRole)}
      canSetInstallDate={maySetInstallDate}
      canArchive={pageAllowed(userRole, rolePerms, BOARD_ARCHIVE_KEY)}
      canEditTimeline={pageAllowed(userRole, rolePerms, BOARD_TIMELINE_KEY) || coordinator}
      canSetYear={boardRightAllowed(BOARD_YEAR_KEY, userRole, myPerms, coordinator)}
      // Partial shipped: every project (Roles page, or a Coordinator), or only own ones (T-Lines PMs).
      canPartialShip={boardRightAllowed(PARTIAL_SHIP_KEY, userRole, myPerms, coordinator) ? 'all' : pageAllowed(userRole, rolePerms, PARTIAL_SHIP_OWN_KEY) ? 'own' : false}
      // A server element passed as a prop into a client component is checked like a list child in
      // dev (React 19 / Next 16) — the key only silences that false "unique key" warning.
      top={isDashboard
        ? <div key="top-summary"><LiveRefresh name="tlines-pm" tables={['documents', 'document_approvals', 'projects', 'opportunities']} /><DailyOverview fullName={profile?.full_name ?? ''} role={userRole} />{alertsStrip}</div>
        : <div key="top-summary"><LiveRefresh name="tlines-pm" tables={['documents', 'document_approvals', 'projects', 'opportunities']} /><TopSummaryRow fullName={profile?.full_name ?? ''} role={userRole} kpis={kpis} /></div>}
    />
  );
}
