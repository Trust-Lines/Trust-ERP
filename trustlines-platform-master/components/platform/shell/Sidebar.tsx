'use client';

import * as React from 'react';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  CalendarRange,
  HardDrive,
  HardHat,
  LayoutDashboard,
  House,
  FolderKanban,
  CheckSquare,
  Factory,
  ClipboardCheck,
  ClipboardList,
  Gauge,
  Truck,
  Building,
  Contact,
  Building2,
  BookUser,
  Palette,
  Users,
  ScrollText,
  TriangleAlert,
  Flag,
  Settings,
  Bell,
  FolderSearch, FolderSync, ListRestart, FileBarChart,
  Trash2,
  ShieldCheck,
  Globe,
  Target,
  BarChart3,
  ListChecks,
  Package,
  Armchair,
  Receipt,
  Inbox,
  QrCode,
  Mail,
  UserSearch,
  PanelLeftClose,
  PanelLeftOpen,
  DraftingCompass,
  Wrench,
  Landmark,
  CreditCard,
  Phone,
  PieChart,
  Wallet,
  CalendarDays,
  MailOpen,
  Library,
  SwatchBook,
  Layers,
  MessageSquareQuote,
  MessagesSquare,
  ChartNoAxesCombined,
  Boxes,
  UserRound,
  Calculator,
} from 'lucide-react';
import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip';
import type { UserRole } from '@/types/database';
import { pageAllowed } from '@/lib/permissions/catalog';
import { DEFAULT_LOGO } from '@/lib/regionLogo';
import { UserMenu } from './UserMenu';
import { IntentLink } from './IntentLink';
import { MonitorPcIcon } from '@/components/platform/it/MonitorPcIcon';

// Design: Figma "TRUST-LINES ERP" → "Shell (Task 11)" (112:15713): 72px icon rail + 232px panel
// that lists the selected group's pages; collapsing hides the panel. Light + dark.
interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  perm: string;
  exact?: boolean;
  /** Other pages this one link stands for: the first the user may open becomes the link. */
  alts?: { href: string; perm: string }[];
  /** More paths that light this link up (its sub-pages / tabs). */
  also?: string[];
}

export const ROLE_LABELS: Record<string, string> = {
  ops_manager: 'Ops Manager',
  pm_millwork: 'PM · Millwork',
  pm_ceiling: 'PM · Ceiling',
  trustlines_pm: 'TL Project Manager',
  tlines_pm: 'T-Lines PM',
  qc_responsible: 'QC Responsible',
  logistics: 'Logistics',
  accounting: 'Accounting',
  production_manager: 'Production Manager',
  project_manager: 'Project Manager',
  general_manager: 'General Manager',
  accountant: 'Accountant',
  designer: 'Designer',
  sales_marketing_manager: 'Sales & Marketing Manager',
  sales_rep: 'Sales Rep',
  design_lead: 'Design Lead',
  shop_drawer: 'Shop Drawer',
  supply_manager: 'Supply Manager',
  supply_user: 'Supply User',
  production_user: 'Production User',
  warehouse_manager: 'Warehouse Manager',
  warehouse_user: 'Warehouse User',
  marketing_pr: 'Marketing & PR',
  marketing_manager: 'Marketing Manager',
};

// 2026-11-09: the top group is "T-Lines PM" — everything a T-Lines PM works from in one place:
// the branch board (was "Dashboard" at /dashboard), the PM workspace (was Supply → PM) and
// meetings. "Dashboard" will come back as separate per-section dashboards.
// 2026-12-22: "Board" left the group — the main Dashboard is the board (/tlines-pm redirects there).
const TLINES_PM_NAV: NavItem[] = [
  { label: 'PM Workspace', href: '/pm',        icon: ClipboardList,   perm: 'page.pm' },
  // The installation plan (was the "Installation_Planning" workbook).
  { label: 'Installation', href: '/tlines-pm/installation', icon: CalendarRange, perm: 'page.installation' },
  // Won deals no system has a project for (migration 172): someone decides what each one is.
  { label: 'Won deals — no project', href: '/won-deals', icon: Flag, perm: 'page.won_deals' },
  // "My meetings" moved to My Workspace → Calendar & Meetings (2026-11-11).
];

// 2026-11-16: the main dashboard gets its own rail icon (Figma "General Manager" 767:13745,
// "layout-dashboard" as the first active destination). A one-page group, so the rail icon links
// straight to /dashboard. Same page key as the board: /dashboard shows the same data.
const DASHBOARD_NAV: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, perm: 'page.dashboard', exact: true },
];

// 2026-11-11: My Workspace — one person's own work, whatever their department: tasks assigned
// to them, approvals waiting on them, their meetings, messages and notifications. Each page
// reads the existing modules with those modules' access rules (lib/myWorkspace). HR "My work",
// HR "Messages" and T-Lines PM "My meetings" moved here; their old URLs redirect.
const MY_WORKSPACE_NAV: NavItem[] = [
  { label: 'Overview',             href: '/workspace',               icon: LayoutDashboard, perm: 'page.my_workspace', exact: true },
  { label: 'My Tasks',             href: '/workspace/tasks',         icon: ListChecks,      perm: 'page.my_workspace' },
  // General task list (migration 188): tasks given to anyone, optionally on a project.
  { label: 'Tasks',                href: '/tasks',                   icon: ClipboardList,   perm: 'page.tasks' },
  { label: 'My Approvals',         href: '/workspace/approvals',     icon: CheckSquare,     perm: 'page.my_workspace' },
  { label: 'Calendar & Meetings',  href: '/workspace/calendar',      icon: CalendarDays,    perm: 'page.my_workspace' },
  { label: 'Messages',             href: '/workspace/messages',      icon: MessagesSquare,  perm: 'page.my_workspace' },
  { label: 'Notifications',        href: '/workspace/notifications', icon: Bell,            perm: 'page.my_workspace' },
];
// IT (Figma "IT Tickets", 828:37587): one-page group, so the rail icon opens the tickets page.
const IT_NAV: NavItem[] = [
  { label: 'Tickets', href: '/it/tickets', icon: MonitorPcIcon, perm: 'page.it_requests' },
  // Figma "Items Library" (843:41158): the IT equipment list, same page switch as Tickets.
  { label: 'Items Library', href: '/it/items', icon: HardDrive, perm: 'page.it' },
  // Figma "IT / Staff Members" (879:13180): who holds which IT equipment.
  { label: 'Staff Members', href: '/it/staff', icon: Users, perm: 'page.it' },
  // Figma "IT / Mails" (879:12933): company mailboxes.
  { label: 'Mails', href: '/it/mails', icon: Mail, perm: 'page.it' },
  // Figma "IT / Subscriptions" (908:22728): company software subscriptions.
  { label: 'Subscriptions', href: '/it/subscriptions', icon: CreditCard, perm: 'page.it' },
  // Figma "IT / Phone Numbers" (966:39447): company phone lines and who holds them.
  { label: 'Phone Numbers', href: '/it/phones', icon: Phone, perm: 'page.it' },
];

// Design: the jobs workspace plus the shared library around it.
const DESIGN_NAV: NavItem[] = [
  { label: 'Projects',          href: '/design',           icon: Palette,            perm: 'page.design' },
  { label: 'Folder matching',   href: '/design/folders',   icon: FolderSync,         perm: 'page.design_folders' },
  { label: 'Asset Library',     href: '/design/assets',    icon: Library,            perm: 'page.design_assets' },
  { label: 'Brand Kits',        href: '/design/brands',    icon: SwatchBook,         perm: 'page.design_brands' },
  { label: 'Materials',         href: '/design/materials', icon: Layers,             perm: 'page.design_materials' },
  { label: 'Products',          href: '/design/products',  icon: Armchair,           perm: 'page.design_products' },
  { label: 'Customer Reviews',  href: '/design/reviews',   icon: MessageSquareQuote, perm: 'page.design_reviews' },
  { label: 'Product Videos',    href: '/design/videos',    icon: QrCode,             perm: 'page.design_videos' },
];

// "Supply" → /projects. User feedback 2026-08-28: a separate /supply route next to the project
// list was one extra page too many ("fazladan sayfa lazım değil, yeterli sayfada lazım"). The
// "waiting on me / blocked" summary (item-plan/list/PO/PF status for pm_millwork/pm_ceiling) now
// lives at the TOP of this same /projects page instead of a second destination.
// 2026-10-21 (Figma "All Pages"): the old "Projects" group is now "Supply" and its /projects
// item is labelled "Projects"; Clients, Suppliers and QC moved here from Operations (Expenses
// went to Finance).
// 2026-11-11: Supply and Operations are one "Operations" group — the user wanted one place for
// projects, approvals, production, stock and the rest, and no Supply group in the sidebar.
// `internal` items stay hidden from external (tlines_pm) users exactly as before; tlines_pm
// still sees Projects and Approvals, now under Operations.
const OPERATIONS_NAV: (NavItem & { internal?: boolean })[] = [
  { label: 'Projects',    href: '/projects',    icon: FolderKanban,   perm: 'page.projects' },
  { label: 'Folder matching', href: '/projects/folders', icon: FolderSync, perm: 'page.supply_folders', internal: true },
  // Customers (T-Lines' end customers) is under Sales & Marketing, not here (GM 2026-12-30).
  { label: 'Approvals',   href: '/approvals',   icon: CheckSquare,    perm: 'page.approvals' },
  // Not "internal": a role sees it when the Roles page gives it the Production board (tlines_pm
  // too — the board then leaves out PF fields and money for them, lib/production/access.ts).
  { label: 'Production',  href: '/production',  icon: Factory,        perm: 'page.production' },
  // Printable reports from the board's rows (PF codes: never tlines_pm).
  { label: 'Reports',     href: '/production/reports', icon: FileBarChart, perm: 'page.reports', internal: true },
  { label: 'Logistics',   href: '/logistics',   icon: Truck,          perm: 'page.logistics',  internal: true },
  // Same access as Management; the page also refuses tlines_pm (PF / vendor prices).
  { label: 'Trust Stock', href: '/trust-stock', icon: Boxes,          perm: 'page.management', internal: true },
  { label: 'Clients',     href: '/clients',     icon: Building2,      perm: 'page.clients',    internal: true },
  { label: 'Suppliers',   href: '/suppliers',   icon: Package,        perm: 'page.suppliers',  internal: true },
  // Vendor prices and balances (PF codes): never tlines_pm.
  { label: 'Supplier Total', href: '/supplier-total', icon: Calculator, perm: 'page.supplier_total', internal: true },
  { label: 'QC',          href: '/qc',          icon: ClipboardCheck, perm: 'page.qc',         internal: true },
  { label: 'Management',  href: '/management',  icon: Gauge,          perm: 'page.management', internal: true },
];

// Invoices, Payments and Budgets are placeholder pages for now, gated like Expenses.
const FINANCE_NAV: NavItem[] = [
  { label: 'Invoices', href: '/invoices', icon: Landmark,   perm: 'page.invoices' },
  { label: 'Payments', href: '/payments', icon: CreditCard, perm: 'page.payments' },
  { label: 'Expenses', href: '/expenses', icon: Receipt,    perm: 'page.expenses' },
  { label: 'Budgets',  href: '/budgets',  icon: PieChart,   perm: 'page.budgets' },
];

const ADMIN_NAV: NavItem[] = [
  { label: 'Team',                href: '/team',           icon: Users,        perm: 'page.team' },
  { label: 'Roles & permissions', href: '/roles',          icon: ShieldCheck,  perm: 'page.roles' },
  { label: 'Trash',               href: '/projects/trash', icon: Trash2,       perm: 'page.trash' },
  { label: 'Dropbox Wizard',      href: '/dropbox-wizard', icon: FolderSearch, perm: 'page.dropbox_wizard' },
  { label: 'Dropbox Matching',    href: '/dropbox-matching', icon: FolderSync, perm: 'page.dropbox_wizard' },
  { label: 'Audit Log',           href: '/audit',          icon: ScrollText,   perm: 'page.audit' },
  // What the daily data checks found (lib/dataAlerts, migration 169). The page itself is GM / Ops only.
  { label: 'Data Alerts',         href: '/data-alerts',    icon: TriangleAlert, perm: 'page.audit' },
  { label: 'Settings',            href: '/settings',       icon: Settings,     perm: 'page.settings' },
];

// Human Resources (Figma "HR board", 585:3113). Same access as Team until HR has its own key.
const HR_NAV: NavItem[] = [
  { label: 'Dashboard', href: '/hr',          icon: LayoutDashboard,     perm: 'page.team' },
  { label: 'Staff',     href: '/hr/staff',    icon: Users,               perm: 'page.team' },
  { label: 'Requests',  href: '/hr/requests', icon: Inbox,               perm: 'page.team' },
  // "My work" and "Messages" were personal — now in My Workspace.
  { label: 'Calendar',  href: '/hr/calendar', icon: CalendarDays,        perm: 'page.team' },
  { label: 'Reports',   href: '/hr/reports',  icon: ChartNoAxesCombined, perm: 'page.team' },
];

// 2026-11-26: one Sales & Marketing group, tidied — daily work first, then the pipeline, contacts,
// marketing tools and the manager pages. Pages that did the same job are one link now: the link
// opens the first of them the user may open, and the others are tabs on that page (SectionTabs).
// Quick Deal and Design Reviews are buttons on the CRM Board instead of their own links.
const SALES_MARKETING_NAV: NavItem[] = [
  { label: 'Home',                href: '/marketing',          icon: House,       perm: 'page.marketing', exact: true },
  { label: 'Inbox',               href: '/sales-inbox',        icon: Globe,       perm: 'page.sales_web_leads' },
  { label: 'Tasks',               href: '/sales-tasks',        icon: ListChecks,  perm: 'page.sales_tasks' },
  { label: 'CRM Board',           href: '/leads',              icon: Target,      perm: 'page.leads', exact: true, also: ['/leads/new'] },
  { label: 'Clients & Leads',     href: '/sales-clients',      icon: BookUser,   perm: 'page.sales_clients' },
  { label: 'Contacts', href: '/marketing/contact-manager', icon: UserSearch, perm: 'page.marketing_contact_manager',
    alts: [{ href: '/marketing/prospects', perm: 'page.marketing_contacts' }, { href: '/sales-contacts', perm: 'page.sales_contacts' }],
    also: ['/marketing/import'] },
  // T-Lines' end customers (not Trust Lines'): moved here from Operations (GM 2026-12-30).
  { label: 'Customers',           href: '/customers',          icon: Contact,     perm: 'page.customers' },
  { label: 'Events & Campaigns',  href: '/marketing/campaigns', icon: QrCode,     perm: 'page.marketing_campaigns' },
  { label: 'Email', href: '/marketing/email', icon: MailOpen, perm: 'page.marketing_email',
    alts: [{ href: '/marketing/mail-templates', perm: 'page.marketing_mail_templates' }] },
  { label: 'Website',             href: '/marketing/website',  icon: Globe,       perm: 'page.marketing_website' },
  // Manager pages — each follows its own Roles & Permissions key.
  { label: 'Reports',             href: '/sales-dashboard',    icon: BarChart3,   perm: 'page.sales_dashboard' },
  { label: 'Sales Team',          href: '/sales-team',         icon: Users,       perm: 'page.sales_team' },
  { label: 'ClickUp Review',      href: '/clickup-review',     icon: ListRestart, perm: 'page.clickup_review' },
];
// 2026-12-25 shelved (not deleted — the pages, routes and Roles switches stay; add the line back
// to bring one back): Handoffs (/sales-projects, the same deals as the CRM Board), Social Media
// and Calendar (never used), Trash (still opened from the CRM Board and Contacts buttons).
// Customers moved to Operations, next to Projects.

export function roleLabel(role: string) {
  return ROLE_LABELS[role] || role.replace(/_/g, ' ');
}

interface SidebarProps {
  userRole: UserRole;
  userPerms?: Record<string, boolean>;
  userName: string;
  userEmail: string;
  logoSrc?: string;
}

type IconType = React.ComponentType<{ className?: string; strokeWidth?: number }>;
export interface NavSection {
  key: string;
  title: string;
  icon: IconType;
  items: NavItem[];
  activeOverride?: string;
}

const COLLAPSE_KEY = 'trustlines_sidebar_collapsed';
const RAIL_ICON = 'h-6 w-6';
const RAIL_ITEM_BASE = 'flex w-full items-center justify-center rounded-md px-2.5 transition-colors';
const RAIL_IDLE = 'h-[30px] text-[#787881] hover:bg-primary-50 hover:text-secondary-700 dark:hover:bg-primary-800 dark:hover:text-primary-50';
const RAIL_ACTIVE = 'h-12 bg-secondary-700 text-white dark:bg-secondary-50 dark:text-primary-950';
const DIVIDER = 'h-px w-full bg-primary-100 dark:bg-primary-600';

const onPath = (pathname: string, href: string, exact?: boolean) =>
  pathname === href || (!exact && !!pathname?.startsWith(`${href}/`));

/** How closely the page matches a link (the longest of its paths that matches; 0 = not at all). */
function matchLength(pathname: string, item: NavItem) {
  const own = onPath(pathname, item.href, item.exact) ? item.href.length : 0;
  return Math.max(own, ...(item.also ?? []).map(h => (onPath(pathname, h) ? h.length : 0)));
}

/** Longest matching href in a section (so /leads/new beats /leads), or the override. */
function activeHrefIn(section: NavSection, pathname: string) {
  if (section.activeOverride && section.items.some(i => i.href === section.activeOverride)) return section.activeOverride;
  let best = ''; let bestLen = 0;
  for (const i of section.items) {
    const len = matchLength(pathname, i);
    if (len > bestLen) { best = i.href; bestLen = len; }
  }
  return best;
}

/** Groups and pages this user may open — shared by the sidebar and the top-bar page search. */
export function buildNavSections(userRole: UserRole, userPerms: Record<string, boolean> | undefined, quickDealActive = false): NavSection[] {
  const isInternal = userRole !== 'tlines_pm';
  // Every link checks its own page key (Roles & Permissions); a page a role hasn't set yet
  // follows its old default — see pageAllowed in lib/permissions/catalog.ts.
  const allowed = (items: NavItem[]) => items.filter(i => pageAllowed(userRole, userPerms, i.perm));
  // A link standing for several pages opens the first one this user may open.
  const resolve = (items: NavItem[]) => items.flatMap(i => {
    const options = [{ href: i.href, perm: i.perm }, ...(i.alts ?? [])];
    const pick = options.find(o => pageAllowed(userRole, userPerms, o.perm));
    if (!pick) return [];
    return [{ ...i, href: pick.href, perm: pick.perm, also: [...(i.also ?? []), ...options.map(o => o.href).filter(h => h !== pick.href)] }];
  });
  const salesMarketingItems = resolve(SALES_MARKETING_NAV);
  // Customers alone doesn't open the group: Trust Lines' internal roles have it, but it is T-Lines'.
  const showSales = salesMarketingItems.some(i => i.href !== '/customers');
  const sections: NavSection[] = [
    { key: 'dashboard', title: 'Dashboard', icon: LayoutDashboard, items: allowed(DASHBOARD_NAV) },
    { key: 'my-workspace', title: 'My Workspace', icon: UserRound, items: allowed(MY_WORKSPACE_NAV) },
    { key: 'tlines-pm', title: 'T-Lines PM', icon: HardHat, items: allowed(TLINES_PM_NAV) },
    ...(showSales ? [{ key: 'sales', title: 'Sales & Marketing', icon: Target, items: salesMarketingItems, activeOverride: quickDealActive ? '/leads' : undefined }] : []),
    { key: 'design', title: 'Design', icon: DraftingCompass, items: allowed(DESIGN_NAV) },
    { key: 'it', title: 'IT', icon: MonitorPcIcon, items: allowed(IT_NAV) },
    { key: 'operations', title: 'Operations', icon: Factory, items: allowed(OPERATIONS_NAV.filter(i => isInternal || !i.internal)) },
    ...(isInternal ? [{ key: 'finance', title: 'Finance', icon: Wallet, items: allowed(FINANCE_NAV) }] : []),
    ...(isInternal ? [{ key: 'hr', title: 'Human Resources (HR)', icon: Building, items: allowed(HR_NAV) }] : []),
    ...(isInternal ? [{ key: 'admin', title: 'Admin', icon: Wrench, items: allowed(ADMIN_NAV) }] : []),
  ].filter(s => s.items.length > 0);
  return sections;
}

export function Sidebar({
  userRole,
  userPerms,
  userName,
  userEmail,
  logoSrc,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const quickDealActive = pathname === '/leads' && searchParams?.get('view') === 'quick_deal';

  const [collapsed, setCollapsed] = useState(false);
  const [browsing, setBrowsing] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(COLLAPSE_KEY);
      if (stored !== null) setCollapsed(stored === '1');
    } catch { }
  }, []);

  // A rail click previews another group; navigating anywhere snaps back to the page's own group.
  useEffect(() => { setBrowsing(null); }, [pathname]);

  function setCollapsedPersisted(next: boolean) {
    setCollapsed(next);
    try { window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0'); } catch { }
  }

  const roleDisplay = roleLabel(userRole);

  const sections = buildNavSections(userRole, userPerms, quickDealActive);

  // The page's own group: the one holding the longest matching href.
  const pageSectionKey = sections
    .map(s => ({ key: s.key, len: activeHrefIn(s, pathname).length }))
    .filter(s => s.len > 0)
    .sort((a, b) => b.len - a.len)[0]?.key ?? null;
  // A page outside every group falls back to the first real group, never to the Dashboard icon.
  const firstGroupKey = sections.find(s => s.key !== 'dashboard')?.key ?? null;
  const shownKey = browsing ?? pageSectionKey ?? firstGroupKey ?? sections[0]?.key ?? null;
  const shown = sections.find(s => s.key === shownKey);
  const shownActiveHref = shown && shown.key === pageSectionKey ? activeHrefIn(shown, pathname) : '';
  const canSettings = pageAllowed(userRole, userPerms, 'page.settings');
  // The Dashboard rail icon opens the dashboard on its own: no secondary panel beside it.
  const dashboardOnly = shown?.key === 'dashboard';
  const panelOpen = !collapsed && !dashboardOnly;
  function togglePanel() {
    if (panelOpen) { setCollapsedPersisted(true); return; }
    if (collapsed) setCollapsedPersisted(false);
    if (dashboardOnly && firstGroupKey) setBrowsing(firstGroupKey);
  }

  return (
    <aside
      // sticky, not the old fixed-shell/overflow-hidden trick — AppShell's outer container no
      // longer clips to h-screen (2026-09-23, so short pages don't force-fill the viewport
      // with empty content-area background), so the sidebar has to pin itself instead.
      className="sticky top-0 z-20 flex h-screen shrink-0 select-none font-ui"
    >
      {/* ── Icon rail ─────────────────────────────────────────── */}
      <nav
        aria-label="Workspace groups"
        className="flex h-full w-[72px] flex-col items-center justify-between overflow-y-auto overflow-x-hidden border-r border-primary-100 bg-ui-page-bg px-3 pt-[30px] pb-5 scrollbar-none dark:border-primary-600"
      >
        <div className="flex w-full flex-col items-center gap-10">
          <RailTip
            label={panelOpen ? 'Close sidebar' : 'Open sidebar'}
            render={
              <button
                type="button"
                onClick={togglePanel}
                aria-label={panelOpen ? 'Close sidebar' : 'Open sidebar'}
                className="grid h-6 w-6 cursor-pointer place-items-center rounded text-secondary-700 hover:text-primary-500 dark:text-primary-50 dark:hover:text-primary-200"
              />
            }
          >
            {panelOpen ? <PanelLeftClose className={RAIL_ICON} strokeWidth={1.5} /> : <PanelLeftOpen className={RAIL_ICON} strokeWidth={1.5} />}
          </RailTip>

          <div className="flex w-full flex-col items-center gap-[30px]">
            <div className="flex h-4 w-full items-center"><div className={DIVIDER} /></div>
            {sections.map(s => {
              const Icon = s.icon;
              const active = s.key === shownKey;
              const cls = `${RAIL_ITEM_BASE} ${active ? RAIL_ACTIVE : RAIL_IDLE}`;
              // A single-page group goes straight to its page. The click pushes the route itself and
              // drops any rail preview (`browsing`), so leaving another section always lands here —
              // a plain Link alone could be left behind when the previous group had set `browsing`.
              if (s.items.length === 1) {
                const target = s.items[0].href;
                return (
                  <RailTip
                    key={s.key}
                    label={s.title}
                    render={
                      <IntentLink
                        href={target}
                        aria-label={s.title}
                        aria-current={s.key === pageSectionKey ? 'page' : undefined}
                        className={cls}
                        onClick={e => {
                          e.preventDefault();
                          setBrowsing(null);
                          if (pathname !== target) router.push(target);
                        }}
                      />
                    }
                  >
                    <Icon className={RAIL_ICON} strokeWidth={1.5} />
                  </RailTip>
                );
              }
              return (
                <RailTip
                  key={s.key}
                  label={s.title}
                  render={
                    <button
                      type="button"
                      aria-label={s.title}
                      aria-pressed={active}
                      // A group icon goes to the group's first page (unless you're already in that
                      // group) and opens its panel — so leaving the Dashboard (which has no panel)
                      // always lands somewhere. The active state flips at once via `browsing`.
                      onClick={() => {
                        setBrowsing(s.key);
                        if (collapsed) setCollapsedPersisted(false);
                        if (s.key !== pageSectionKey && s.items[0]) router.push(s.items[0].href);
                      }}
                      // Hovering a group = intent to open one of its pages: warm their loading shells.
                      onMouseEnter={() => s.items.forEach(i => router.prefetch(i.href))}
                      className={`${cls} cursor-pointer`}
                    />
                  }
                >
                  <Icon className={RAIL_ICON} strokeWidth={1.5} />
                </RailTip>
              );
            })}
          </div>
        </div>

        <div className="flex w-full flex-col items-center gap-10 pt-10">
          <div className={DIVIDER} />
          <div className="flex flex-col items-center gap-[30px]">
            <RailTip label="Notifications" render={<IntentLink href="/workspace/notifications" aria-label="Notifications" className="text-[#787881] hover:text-secondary-700 dark:hover:text-primary-50" />}>
              <Bell className={RAIL_ICON} strokeWidth={1.5} />
            </RailTip>
            {canSettings && (
              <RailTip label="Settings" render={<IntentLink href="/settings" aria-label="Settings" className="text-[#787881] hover:text-secondary-700 dark:hover:text-primary-50" />}>
                <Settings className={RAIL_ICON} strokeWidth={1.5} />
              </RailTip>
            )}
          </div>
          <div className={DIVIDER} />
          <UserMenu userName={userName} userEmail={userEmail} roleDisplay={roleDisplay} variant="rail" />
        </div>
      </nav>

      {/* ── Group panel ───────────────────────────────────────── */}
      {panelOpen && (
        <div className="flex h-full w-[232px] flex-col justify-between overflow-y-auto overflow-x-hidden border-r border-primary-100 bg-ui-page-bg px-4 pt-6 pb-5 scrollbar-none dark:border-primary-600">
          <div className="flex w-full flex-col gap-[52px]">
            <BrandLogo logoSrc={logoSrc} />

            {shown && (
              <div className="flex w-full flex-col gap-2.5">
                <p className="flex h-6 items-start pl-2.5 text-xs font-medium leading-4 text-primary-300 dark:text-primary-400">{shown.title}</p>
                {shown.items.map(item => {
                  const Icon = item.icon;
                  const active = item.href === shownActiveHref;
                  return (
                    <IntentLink
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={`flex h-[30px] w-full items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors ${
                        active
                          ? 'bg-secondary-700 font-semibold text-primary-50 dark:bg-secondary-50 dark:text-primary-950'
                          : 'text-[#787881] hover:bg-primary-50 hover:text-secondary-700 dark:hover:bg-primary-800 dark:hover:text-primary-50'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    </IntentLink>
                  );
                })}
              </div>
            )}
          </div>

          <p className="flex items-start gap-2 pt-6 text-[11px] leading-[1.4] text-primary-400 dark:text-primary-200">
            <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span className="min-w-0 truncate">{roleDisplay}</span>
          </p>
        </div>
      )}
    </aside>
  );
}

/**
 * Rail hover label (Figma "Hover title"): 30px pill to the right of the icon — primary-50 fill,
 * primary-100 1px border, 6px radius, 13px/500 body-text label. Portalled so the rail's
 * overflow clipping doesn't cut it off.
 */
function RailTip({ label, render, children }: { label: string; render: React.ReactElement; children: React.ReactNode }) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger delay={150} render={render}>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner side="right" sideOffset={12} className="isolate z-50">
          <TooltipPrimitive.Popup className="flex h-[30px] items-center whitespace-nowrap rounded-md border border-primary-100 bg-primary-50 px-2.5 font-ui text-[13px] font-medium leading-none text-primary-500 transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 dark:border-primary-600 dark:bg-primary-800 dark:text-primary-50">
            {label}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/** T Holding mark for the default workspace; region workspaces keep their own logo. */
function BrandLogo({ logoSrc }: { logoSrc?: string }) {
  if (!logoSrc || logoSrc === DEFAULT_LOGO) {
    return (
      <div className="flex h-[54px] w-full items-center justify-center">
        <Image src="/login/t-holding-logo.svg" alt="T Holding" width={130} height={54} priority className="h-[54px] w-auto dark:hidden" />
        <Image src="/login/t-holding-logo-dark.svg" alt="T Holding" width={130} height={54} priority className="hidden h-[54px] w-auto dark:block" />
      </div>
    );
  }
  return (
    <div className="flex h-[54px] w-full items-center justify-center">
      <Image src={logoSrc} alt="Workspace logo" width={130} height={54} priority unoptimized className="max-h-[54px] w-auto object-contain dark:brightness-0 dark:invert" />
    </div>
  );
}
