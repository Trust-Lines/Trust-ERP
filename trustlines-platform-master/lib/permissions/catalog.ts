import { DASHBOARD_ONLY_KEY, DASHBOARD_PAGE_KEY } from './dashboardOnly';
import { SALES_HANDOFF_ROLES, SALES_INTAKE_ROLES, SALES_TEAM_ADMIN_ROLES } from '@/lib/sales/roles';
import { TLINES_DASHBOARD_ROLES } from '@/lib/keyClients/roles';
import { PROJECT_FINANCE_READ_ROLES } from '@/lib/finance/projectTotals';
import { DESIGN_APPROVALS_ENABLED } from '@/lib/design/approvals';

export type PermCategory = 'page' | 'edit' | 'sign' | 'view' | 'notify' | 'progress';

export const PAGE_ROUTES: { key: string; route: string }[] = [
  { key: 'page.my_workspace',    route: '/workspace' },
  { key: 'page.tasks',           route: '/tasks' },
  { key: 'page.dashboard',       route: '/tlines-pm' },
  { key: 'page.projects',        route: '/projects' },
  { key: 'page.pm',              route: '/pm' },
  { key: 'page.installation',    route: '/tlines-pm/installation' },
  { key: 'page.won_deals',       route: '/won-deals' },
  { key: 'page.customers',       route: '/customers' },
  { key: 'page.design',          route: '/design' },
  { key: 'page.design_assets',   route: '/design/assets' },
  { key: 'page.design_brands',   route: '/design/brands' },
  { key: 'page.design_materials', route: '/design/materials' },
  { key: 'page.design_reviews',  route: '/design/reviews' },
  { key: 'page.design_videos',   route: '/design/videos' },
  { key: 'page.design_folders',  route: '/design/folders' },
  { key: 'page.design_products', route: '/design/products' },
  { key: 'page.supply_folders',  route: '/projects/folders' },
  { key: 'page.approvals',       route: '/approvals' },
  { key: 'page.notifications',   route: '/workspace/notifications' },
  { key: 'page.clients',         route: '/clients' },
  { key: 'page.marketing',       route: '/marketing' },
  { key: 'page.marketing_contacts', route: '/marketing/prospects' },
  { key: 'page.marketing_contact_manager', route: '/marketing/contact-manager' },
  { key: 'page.marketing_import', route: '/marketing/import' },
  { key: 'page.marketing_email', route: '/marketing/email' },
  { key: 'page.marketing_mail_templates', route: '/marketing/mail-templates' },
  { key: 'page.marketing_campaigns', route: '/marketing/campaigns' },
  { key: 'page.marketing_social', route: '/marketing/social' },
  { key: 'page.marketing_calendar', route: '/marketing/calendar' },
  { key: 'page.marketing_website', route: '/marketing/website' },
  { key: 'page.marketing_trash', route: '/marketing/prospects/trash' },
  { key: 'page.sales_web_leads', route: '/sales-inbox' },
  { key: 'page.sales_contacts',  route: '/sales-contacts' },
  { key: 'page.leads',           route: '/leads' },
  { key: 'page.sales_clients',   route: '/sales-clients' },
  { key: 'page.sales_tasks',     route: '/sales-tasks' },
  { key: 'page.sales_handoffs',  route: '/sales-projects' },
  { key: 'page.sales_dashboard', route: '/sales-dashboard' },
  { key: 'page.sales_team',      route: '/sales-team' },
  { key: 'page.leads_trash',     route: '/leads/trash' },
  { key: 'page.production',      route: '/production' },
  { key: 'page.reports',         route: '/production/reports' },
  { key: 'page.qc',              route: '/qc' },
  { key: 'page.it_requests',     route: '/it/tickets' },
  { key: 'page.it',              route: '/it/items' },
  { key: 'page.logistics',       route: '/logistics' },
  { key: 'page.management',      route: '/management' },
  { key: 'page.tlines_dashboard', route: '/tlines-dashboard' },
  { key: 'page.suppliers',       route: '/suppliers' },
  { key: 'page.supplier_total',  route: '/supplier-total' },
  { key: 'page.expenses',        route: '/expenses' },
  { key: 'page.invoices',        route: '/invoices' },
  { key: 'page.payments',        route: '/payments' },
  { key: 'page.budgets',         route: '/budgets' },
  { key: 'page.team',            route: '/team' },
  { key: 'page.roles',           route: '/roles' },
  { key: 'page.audit',           route: '/audit' },
  { key: 'page.dropbox_wizard',  route: '/dropbox-wizard' },
  { key: 'page.clickup_review',  route: '/clickup-review' },
  { key: 'page.trash',           route: '/projects/trash' },
  { key: 'page.settings',        route: '/settings' },
];

export interface PermDef { key: string; label: string; hint?: string }
export interface PermGroup { category: PermCategory; title: string; icon: string; perms: PermDef[] }

// Page access is split by area so every page in the sidebar can be switched on/off per role.
export const PERMISSION_GROUPS: PermGroup[] = [
  {
    // The sidebar's My Workspace group: one person's own tasks, approvals, meetings and
    // notifications. Every list in it keeps the access rules of the module the rows come from.
    category: 'page', title: 'Pages · My Workspace', icon: '🧑‍💼',
    perms: [
      { key: 'page.my_workspace',   label: 'My Workspace', hint: 'Overview, My Tasks, My Approvals, Calendar & Meetings, Messages. On for every role until switched off.' },
      { key: 'page.tasks',          label: 'Tasks', hint: 'The general task list: give a task to anyone, optionally on a project, and mention people. Shows the tasks you are part of.' },
    ],
  },
  {
    // Same pages as the sidebar's T-Lines PM group.
    category: 'page', title: 'Pages · T-Lines PM', icon: '🦺',
    perms: [
      { key: 'page.dashboard',      label: 'Board', hint: 'The T-Lines PM branch board. Opens on login.' },
      { key: 'page.pm',             label: 'PM Workspace', hint: 'Personal project priorities. Follows “Projects” until set separately.' },
      { key: 'page.installation',   label: 'Installation plan', hint: 'Register, dashboard, Gantt, teams. Follows “Board” until set separately.' },
      { key: 'page.won_deals',      label: 'Won deals — no project', hint: 'Deals ClickUp closed as won that no system has a project for. GM and ops manager until set separately.' },
    ],
  },
  {
    category: 'page', title: 'Pages · General', icon: '🗂️',
    perms: [
      { key: 'page.approvals',      label: 'Approvals inbox' },
      { key: 'page.notifications',  label: 'Notifications' },
      { key: 'page.settings',       label: 'Settings' },
    ],
  },
  {
    category: 'page', title: 'Pages · Marketing', icon: '📣',
    perms: [
      { key: 'page.marketing',      label: 'Marketing Home', hint: 'The Marketing workspace. A Marketing page you haven’t set separately follows this switch.' },
      { key: 'page.marketing_contacts', label: 'Contacts', hint: 'Contacts query builder, Contact pages, Potentials & Opportunities lists' },
      { key: 'page.marketing_contact_manager', label: 'Contact Manager', hint: 'Browse every Contact without building a query' },
      { key: 'page.marketing_import', label: 'Contact import', hint: 'Excel / business-card import' },
      { key: 'page.marketing_email', label: 'Email Campaigns', hint: 'Email campaigns, sent emails and the do-not-email list' },
      { key: 'page.marketing_mail_templates', label: 'Mail Templates' },
      { key: 'page.marketing_campaigns', label: 'Campaigns & Surveys', hint: 'Trade fair/event campaigns and their public survey link' },
      { key: 'page.marketing_social', label: 'Social Media' },
      { key: 'page.marketing_calendar', label: 'Calendar' },
      { key: 'page.marketing_website', label: 'Website (Store Maker)', hint: 'Public website projects and blog' },
      { key: 'page.marketing_trash', label: 'Marketing Trash', hint: 'Deleted Contacts and Needs' },
    ],
  },
  {
    category: 'page', title: 'Pages · Sales', icon: '🎯',
    perms: [
      { key: 'page.sales_web_leads', label: 'Store Maker Inbox', hint: 'People who wrote in through the Store Maker website' },
      { key: 'page.sales_contacts',  label: 'Contacts', hint: 'Read-only Contact Manager (editing stays with Marketing)' },
      { key: 'page.leads',           label: 'CRM Board & Quick Deals', hint: 'Deals board, lead pages and the new-lead form' },
      { key: 'page.sales_clients',   label: 'Clients & Leads', hint: 'One page for every client and lead: Clients / Leads / Opportunities / Potentials / Brands tabs with shared filters, and a panel with all of a client\'s projects, deals and contacts. Same people as the CRM Board until set separately.' },
      { key: 'page.sales_tasks',     label: 'Sales Tasks' },
      { key: 'page.sales_handoffs',  label: 'Handoffs', hint: 'Opportunities handed from Marketing to Sales' },
      { key: 'page.sales_dashboard', label: 'Sales Dashboard' },
      { key: 'page.sales_team',      label: 'Sales Team' },
      { key: 'page.customers',       label: 'Customers' },
      { key: 'page.leads_trash',     label: 'Sales Trash', hint: 'Deleted leads' },
    ],
  },
  {
    category: 'page', title: 'Pages · Projects & Supply', icon: '📁',
    perms: [
      { key: 'page.projects',       label: 'Projects' },
      { key: 'page.supply_folders', label: 'Projects · Folder matching', hint: 'Operations → Folder matching: link each project to its Supply folder in the team Dropbox (Files tab, document sync, signatures). GM only until set separately.' },
      { key: 'page.design',         label: 'Design · Projects', hint: 'Design → Projects: every project and pre-sale design by number, with its design stage and designers (and the Sales Design jobs at /design/jobs)' },
      { key: 'page.design_assets',  label: 'Design · Asset Library', hint: 'Templates, CAD blocks, standard details. Follows “Design workspace” until set separately.' },
      { key: 'page.design_brands',  label: 'Design · Brand Kits', hint: 'Customer logos, colours, fonts. Follows “Design workspace” until set separately.' },
      { key: 'page.design_materials', label: 'Design · Materials & Finishes', hint: 'Material catalogue with suppliers and prices. Follows “Design workspace” until set separately.' },
      { key: 'page.design_reviews', label: 'Design · Customer Reviews', hint: 'Proposal links sent to customers. Follows “Design workspace” until set separately.' },
      { key: 'page.design_folders', label: 'Design · Folder matching', hint: 'Link each project to its folder on the Design server (\\\\Trust-Supply\\Design): candidates, preview, link / unlink. GM only until set separately.' },
      { key: 'page.design_products', label: 'Design · Products (concept)', hint: 'Concept preview of the Products catalogue: item list, new product wizard, estimator. Nothing is saved. GM only until set separately.' },
      { key: 'page.design_videos', label: 'Design · Product Videos', hint: 'Installation videos behind the packaging sticker QR codes. Follows “Design workspace” until set separately.' },
      { key: 'page.clients',        label: 'Clients' },
      { key: 'page.suppliers',      label: 'Suppliers & finance', hint: 'Supplier profiles, invoices, payments — vendor cost (hidden from client PM)' },
      { key: 'page.supplier_total', label: 'Supplier Total', hint: 'Every vendor’s production, paid, due now and due later, in USD and TL (page, data and Excel). Follows Suppliers until set separately. Never for client PM.' },
      { key: 'page.qc',             label: 'QC' },
    ],
  },
  {
    category: 'page', title: 'Pages · Operations', icon: '🏭',
    perms: [
      { key: 'page.production',     label: 'Production board' },
      { key: 'page.reports',        label: 'Production reports', hint: 'Operations → Reports: printable To Order / Ordered / Not Ordered / On Hold / Received and Sent reports. Follows Production board until set. Never for client PM.' },
      { key: 'page.logistics',      label: 'Logistics' },
      { key: 'page.management',     label: 'Management workspace', hint: 'Company-wide blockers, workload and project health' },
      { key: 'page.tlines_dashboard', label: 'TLines dashboard', hint: 'Projects progress by region, including key clients’ deals before they are signed' },
    ],
  },
  {
    category: 'page', title: 'Pages · IT', icon: '🖥️',
    perms: [
      { key: 'page.it_requests', label: 'Send IT requests', hint: 'IT → Tickets: send a request to IT and follow your own. On for every role until switched off.' },
      { key: 'page.it', label: 'IT management', hint: 'Every ticket, the Items Library and IT → Staff Members. Defaults to General Manager and Ops Manager until switched on per role.' },
    ],
  },
  {
    category: 'page', title: 'Pages · Finance', icon: '💰',
    perms: [
      { key: 'page.expenses',       label: 'Expenses', hint: 'Internal operational spend ledger (hidden from client PM). Invoices, Payments and Budgets follow this until set separately.' },
      { key: 'page.invoices',       label: 'Invoices' },
      { key: 'page.payments',       label: 'Payments' },
      { key: 'page.budgets',        label: 'Budgets' },
    ],
  },
  {
    category: 'page', title: 'Pages · Admin', icon: '🛠️',
    perms: [
      { key: 'page.team',           label: 'Team' },
      { key: 'page.roles',          label: 'Roles & Permissions' },
      { key: 'page.audit',          label: 'Audit log' },
      { key: 'page.dropbox_wizard', label: 'Dropbox Wizard' },
      { key: 'page.clickup_review', label: 'ClickUp Review', hint: 'Contacts the nightly ClickUp sync held back, and the projects waiting for them' },
      { key: 'page.trash',          label: 'Projects Trash' },
    ],
  },
  {
    category: 'edit', title: 'Editing rights (off = view-only)', icon: '✏️',
    perms: [
      { key: 'edit.projects',  label: 'Create / edit / delete projects', hint: 'Off → can open projects but not change them' },
      { key: 'edit.project_open', label: 'Open new projects (short form)', hint: 'Projects → New project: region, service line, customer, address, types with their amounts, delivery date, T-Lines PM and Trust Lines PM — the number and Dropbox folders are made for it. It is not sent to the Trust System until someone presses Send to Trust. GM, ops, T-Lines PMs and the sales & marketing manager until set separately.' },
      { key: 'edit.project_required', label: 'Choose required project fields', hint: 'Settings → Project form: which fields the short New project form and Send to Trust insist on (nothing until chosen; region and service line always). GM only until set separately.' },
      { key: 'edit.design', label: 'Edit design projects', hint: 'Design → Projects: add pre-sale designs, change a design\'s stage, designers and notes. GM, ops and the design lead until set separately.' },
      { key: 'edit.project_to_trust', label: 'Send projects to the Trust System', hint: 'Project page → Send to Trust: opens the project in the Trust System for the Trust Lines team, once everything it needs is filled in. Only projects the person can open. GM, ops, T-Lines PMs and the sales & marketing manager until set separately.' },
      { key: 'edit.clients',   label: 'Manage clients & services' },
      { key: 'edit.customers', label: 'Manage customers & contacts' },
      { key: 'edit.marketing', label: 'Manage Marketing records', hint: 'Prospects, Contacts, Locations, Potentials, intake forms (Phase 00.3+)' },
      { key: 'edit.team',      label: 'Invite / edit / remove members' },
      { key: 'edit.roles',     label: 'Manage roles & permissions' },
      { key: 'edit.production', label: 'Change production board / statuses' },
      { key: 'edit.board_year', label: 'Set the year of dashboard cards', hint: 'Dashboard card → Year: which year (and half) a project is, for cards the Trust System doesn’t know (deals, new projects). Trust cards take theirs from the Trust System. GM and ops manager until set separately; a person marked "Coordinator" on Team gets it too.' },
      { key: 'edit.board_placement', label: 'Add deals to the T-Lines board', hint: 'CRM Board deal → Add to T-Lines board, and the dashboard strip that asks about every deal moved to Ready to start / Deal closed: one card per job (12P-R, 12P-W-ST2…) in the stage picked, standing for the Trust projects and installation plan rows linked to it. GM and ops manager until set separately; a person marked "Coordinator" on Team gets it too.' },
      { key: 'edit.won_deals', label: 'Decide on won deals with no project', hint: 'Won deals — no project: put one on the board in a stage (Completed for a finished job) or mark it as not a project, and undo. GM and ops manager until set separately.' },
      { key: 'edit.sales_products', label: 'Manage standard products', hint: 'Deal window → Make an estimate → Standard products: add, change and remove the products and sale prices salespeople pick from. GM, ops and sales & marketing manager until set separately.' },
      { key: 'edit.board_timeline', label: 'Set project deadlines', hint: 'Dashboard card → Set deadline: make a project Priority (standard times from Finalization) and change any step’s days. Everyone who sees the card sees its deadline strip and warnings. GM until set separately; a person marked "Coordinator" on Team gets it too.' },
      { key: 'edit.board_partial_ship', label: 'Mark partial shipments', hint: 'Dashboard card → Partial shipped: pick the PF rows that left before the rest (they get their own card in Partial Shipped, then Ready For Installation when they arrive) and join the two cards when the rest arrives. Every project. A person marked "Coordinator" on Team gets it too. GM and ops manager until set separately.' },
      { key: 'edit.crm_fix', label: 'Fix clients & brands (merge, rename, undo)', hint: 'Sales → Clients & Leads → Fix data: merge duplicate clients into one (their deals, contacts, locations, files and projects move to the kept record), give a brand one official spelling on every record, and undo any fix. Every fix is in the audit log. GM only until set separately.' },
      { key: 'view.sales_deal_values', label: 'See deal values on Clients & Leads', hint: 'Sales → Clients & Leads: the opportunity Value column and the values in a client\'s panel. Off → the values never leave the server. GM and sales & marketing manager until set separately.' },
      { key: 'view.board_pf_codes', label: 'See PF codes in dashboard card tables', hint: 'Dashboard card → PO + PF / Production / Shipping: the PF code column (only the code — no vendor, PF signature or price), so the T-Lines side can tell which rows were sent. T-Lines PM, GM and ops manager until set separately; the Trust Lines side sees PF codes anyway.' },
      { key: 'edit.board_partial_ship_own', label: 'Mark partial shipments on own projects', hint: 'The same Partial shipped, only on projects where this person is the T-Lines PM. T-Lines PMs see the rows’ PF codes in this list only (nowhere else). T-Lines PM until set separately.' },
      { key: 'edit.task_owners', label: 'Choose task owners', hint: 'Settings → Task owners: pick the groups and people who handle each type (Millwork, Image, Ceiling …), T’s signature, holds and payments. My Tasks shows them that work. GM only until set separately.' },
      { key: 'edit.board_archive', label: 'Archive dashboard cards', hint: 'Dashboard card → Archive, and the board’s Archive list (see every archived project, restore it). The project leaves the board; all its board data is kept in the archive. GM only until set separately.' },
      { key: 'edit.board_company', label: 'Set the company of any dashboard card', hint: 'Dashboard card → Company, on any card that has none yet (Store Maker / Premium Store Fitout / Design Build). Off → a T-Lines PM can still set it on their own cards. GM and ops manager until set separately; a person marked "Coordinator" on Team gets it too.' },
      { key: 'edit.board_assign', label: 'Assign dashboard cards (Trust PM / T-Lines PM)', hint: 'Dashboard card → the Trust PM and T-Lines PM pickers. Off → the card shows who is assigned but can’t change it. GM, ops and sales & marketing manager until set separately; a person marked "Coordinator" on Team gets it too.' },
      { key: 'edit.board_tasks', label: 'Assign dashboard card tasks', hint: 'Dashboard card → T Lines / Trust Lines Tasks: add tasks for anyone, reassign, rename and delete. Off → people can still add tasks for themselves and tick their own. GM, ops and sales & marketing manager until set separately; a person marked "Coordinator" on Team gets it too.' },
      { key: 'edit.it', label: 'Handle IT tickets & equipment', hint: 'Close tickets as solved / not solved, Access Computer, and add / edit / delete IT items. GM and Ops Manager until set separately.' },
      { key: 'edit.payments', label: 'Edit payments', hint: 'Finance → Payments: paid amounts and dates, transaction / invoice numbers, QuickBook. GM and accounting until set separately.' },
      { key: 'edit.installation', label: 'Edit the installation plan & teams', hint: 'Off → can open T-Lines PM → Installation but not change it. GM, ops manager and PMs until set separately.' },
    ],
  },
  {
    // Every part of Operations → Production Board, one switch each. Until a role sets one, it
    // follows "Production board" (viewing) or "Change production board / statuses" (editing).
    category: 'edit', title: 'Production Board', icon: '🏭',
    perms: [
      { key: 'prod.tab_projects',      label: 'Projects tab', hint: 'Follows “Production board” page access until set separately.' },
      { key: 'prod.tab_missing_extra', label: 'Missing & Extra tab', hint: 'Follows “Production board” page access until set separately.' },
      { key: 'prod.tab_direct_orders', label: 'Direct Orders tab', hint: 'Follows “Production board” page access until set separately.' },
      { key: 'prod.view_money',        label: 'Money columns', hint: 'PF/USD, PF/TL, Invoice, Invoice TL and the totals. Off → the columns are hidden.' },
      { key: 'prod.export',            label: 'Export Excel' },
      { key: 'prod.edit_status',       label: 'Change statuses', hint: 'Status, PF Sign Status and PO Status cells. Follows “Change production board” until set separately.' },
      { key: 'prod.view_po',           label: 'PO / USD column', hint: 'One PO price per type, before PF/USD (Trust System). Off until switched on; GM always. Never T-Lines PM.' },
      { key: 'prod.view_multiplier',   label: 'MULTIPLIER column', hint: 'Manual multiplier per type and project total. Sensitive: off until switched on; GM always. Never T-Lines PM.' },
      { key: 'prod.edit_rows',         label: 'Edit rows', hint: 'Vendor, Order Type, the Edit Item panel and Add Item' },
      { key: 'prod.delete_rows',       label: 'Delete rows', hint: 'Right-click a row → Delete Row (goes to the trash)' },
      { key: 'prod.edit_projects',     label: 'Project menu', hint: 'Right-click a project: Urgent, Edit Name / Address / Types, Move Region' },
      { key: 'prod.create_cases',      label: 'Create Missing/Extra & Direct Orders', hint: 'Missing & Extra / Direct Order tabs: + Create. General / ops manager until set separately.' },
      { key: 'prod.edit_project_no',   label: 'Edit Project No', hint: 'Project menu → Edit Project No: renumbers the project and its PF codes. General / ops manager until set separately.' },
      { key: 'prod.delete_projects',   label: 'Delete projects', hint: 'Project menu → Delete Project. General / ops manager until set separately.' },
      { key: 'prod.todo',              label: 'ToDo & Follow Up', hint: 'Edit → Today’s PFs & Follow Up: flag and unflag' },
      { key: 'prod.groups',            label: 'PF Groups', hint: 'Add to Group, Manage Groups (move, remove, delete)' },
      { key: 'prod.half',              label: 'Half assignment', hint: 'Select projects and assign them to the first / second half' },
    ],
  },
  {
    // Trust Stock (Operations → Trust Stock). GM decisions 2026-12-30: prices only with a switch,
    // editing and deleting are separate switches.
    category: 'edit', title: 'Trust Stock', icon: '📦',
    perms: [
      { key: 'stock.view_prices', label: 'Stock prices', hint: 'PF / invoice amounts, unit prices and the Accounting card. Off → not sent to the browser at all.' },
      { key: 'stock.edit',        label: 'Edit Trust Stock', hint: 'Stock lines, products, New Stock. Follows the Trust Stock page until set separately.' },
      { key: 'stock.delete',      label: 'Delete Trust Stock', hint: 'Delete stock lines and products (never ones already used in a project). General / ops manager until set separately.' },
    ],
  },
  {
    category: 'sign', title: 'Signatures', icon: '✍️',
    perms: [
      { key: 'sign.production_millwork', label: 'Production Manager — Millwork / Shelving', hint: 'Sign the Production Manager box on Millwork & Shelving docs/PFs' },
      { key: 'sign.production_ceiling',  label: 'Production Manager — Ceiling / Image / Decoration', hint: 'Sign the Production Manager box on the other categories' },
      { key: 'sign.trust_pm',            label: 'Trust-Lines PM', hint: 'Trust PM on construction & production bundle; Project Manager box on PF' },
      { key: 'sign.client_pm',           label: 'TLines PM', hint: 'Plan Layout, Design Proposal, production bundle & PO Client PM' },
      { key: 'sign.general_manager',     label: 'General Manager', hint: 'General Manager box on PO and PF' },
      { key: 'sign.accountant',          label: 'Accountant (optional)', hint: 'Accountant box on PO and PF — optional, any time' },
      // Design page approval boxes — shelved until signing on the PDF (lib/design/approvals.ts).
      ...(DESIGN_APPROVALS_ENABLED ? [
      { key: 'sign.design_plan_layout',  label: 'Design · Plan Layout approval', hint: 'Design → a design\'s page → Plan Layout tab: tick the Approved box. GM only until set separately.' },
      { key: 'sign.design_estimate',     label: 'Design · Estimate approval', hint: 'Design → a design\'s page → Estimate tab: tick the Approved box. GM only until set separately.' },
      { key: 'sign.design_proposal',     label: 'Design · Design Proposal approval', hint: 'Design → a design\'s page → Design Proposal tab: tick the Approved box of each version (V1, V2 …). GM only until set separately.' },
      { key: 'sign.design_dimension_plan', label: 'Design · Dimension Plan approval', hint: 'Design → a design\'s page → Dimension Plan tab: tick the Approved box. GM only until set separately.' },
      ] : []),
      { key: 'sign.pm_supervisor',       label: 'Project Management Supervisor', hint: 'Optional supervisor box on PO — any time' },
    ],
  },
  {
    category: 'view', title: 'Visibility', icon: '👁️',
    perms: [
      { key: 'view.all_tasks',           label: 'See all tasks', hint: 'Tasks page: see, edit and delete every task, not only the ones you are part of.' },
      { key: 'view.tab_overview',        label: 'Overview tab' },
      { key: 'view.tab_plan_layout',     label: 'Plan Layout tab' },
      { key: 'view.tab_design_proposal', label: 'Design Proposal tab' },
      { key: 'view.tab_construction',    label: 'Construction Drawing tab' },
      { key: 'view.tab_millwork',        label: 'Millwork tab' },
      { key: 'view.tab_shelving',        label: 'Shelving tab' },
      { key: 'view.tab_ceiling',         label: 'Ceiling tab' },
      { key: 'view.tab_image',           label: 'Image tab' },
      { key: 'view.tab_decoration',      label: 'Decoration tab' },
      { key: 'view.pf',                  label: 'Production Forms (PF)', hint: 'See the PF sub-tab inside a category' },
      { key: 'view.po',                  label: 'Purchase Orders (PO)', hint: 'See the PO sub-tab inside a category' },
      { key: 'view.prices',              label: 'Prices & financials', hint: 'PO amounts, price lists, margins' },
      { key: 'view.production_board',    label: 'Production board', hint: 'The operational board / Excel view' },
    ],
  },
  {
    // The tabs of the popup a Dashboard card opens (components/platform/dashboard/BoardItemView).
    category: 'view', title: 'Dashboard project popup', icon: '🗂️',
    perms: [
      { key: 'view.card_deal',         label: 'Potential & Opportunity', hint: 'The deal tabs and its details' },
      { key: 'view.card_finalization', label: 'Finalization', hint: 'The project’s code, stage, site and dates' },
      { key: 'view.card_po_pf',        label: 'PO + PF', hint: 'PF codes and PF / PO signatures per type' },
      { key: 'view.card_production',   label: 'Production', hint: 'Production status per type' },
      { key: 'view.card_shipping',     label: 'Shipping', hint: 'Containers and shipping dates per type' },
      { key: 'view.card_installation', label: 'Installation', hint: 'The installation plan: dates, team, status, blockers' },
      { key: 'view.card_finance',      label: 'Finance', hint: 'Totals by role: the general manager sees PF, PO and margin; the T-Lines side only PO; the Trust Lines side only PF' },
    ],
  },
  {
    category: 'notify', title: 'Notifications', icon: '🔔',
    perms: [
      { key: 'notify.approval_request',  label: 'Approval needed (my signature)', hint: 'Emailed when a document is waiting for my role to sign' },
      { key: 'notify.approval_complete', label: 'Approval completed', hint: 'Emailed when a document is fully approved' },
      { key: 'notify.revision',          label: 'Document revised', hint: 'Emailed when a file is replaced and approval resets' },
      { key: 'notify.hold_t',            label: 'HOLD / T placed', hint: 'Emailed when an order is put on HOLD / T' },
      { key: 'notify.payment',           label: 'Payment due', hint: 'Waiting Payment / Ready to Receive (accountant)' },
      { key: 'notify.ready',             label: 'Order READY', hint: 'Emailed when a PF is marked READY (Client PM)' },
    ],
  },
  {
    category: 'progress', title: 'Progress visibility', icon: '📈',
    perms: [
      { key: 'progress.finalization', label: 'Phase 1 · Finalization' },
      { key: 'progress.construction', label: 'Phase 2 · Construction Documents' },
      { key: 'progress.production',   label: 'Phase 3 · Production' },
      { key: 'progress.delivery',     label: 'Phase 4 · Delivery' },
    ],
  },
];

export const ALL_PERM_KEYS = PERMISSION_GROUPS.flatMap(g => g.perms.map(p => p.key));

export type PermMap = Record<string, boolean>;

export function permCan(perms: PermMap | null | undefined, key: string): boolean {
  if (!perms) return false;
  // Dashboard-only people (migration 168): no page but the Dashboard, whatever the role allows.
  if (perms[DASHBOARD_ONLY_KEY] === true && key.startsWith('page.')) return key === DASHBOARD_PAGE_KEY;
  return perms.all === true || perms[key] === true;
}

// Page keys added after roles were already saved. A role's stored map is used WHOLE (see
// effectivePermissions), so a brand-new key would read as "off" for every saved role and lock
// people out. Instead, until an admin sets the key for a role, it follows what used to decide
// access to that page: its parent key, or the fixed role list the page used to check in code.
// An explicit true/false in the role's map (set on the Roles page) always wins.
export const PAGE_PARENT: Record<string, string> = {
  'page.marketing_contacts': 'page.marketing',
  'page.marketing_contact_manager': 'page.marketing',
  'page.marketing_import': 'page.marketing',
  'page.marketing_email': 'page.marketing',
  'page.marketing_mail_templates': 'page.marketing',
  'page.marketing_social': 'page.marketing',
  'page.marketing_calendar': 'page.marketing',
  'page.marketing_website': 'page.marketing',
  'page.marketing_trash': 'page.marketing',
  'page.invoices': 'page.expenses',
  'page.payments': 'page.expenses',
  'page.budgets': 'page.expenses',
  'page.pm': 'page.projects',
  'page.installation': 'page.dashboard',
  'page.design_assets': 'page.design',
  'page.design_brands': 'page.design',
  'page.design_materials': 'page.design',
  'page.design_reviews': 'page.design',
  'page.design_videos': 'page.design',
  'page.reports': 'page.production',
  'page.supplier_total': 'page.suppliers',
  // Production Board parts: viewing follows the page, editing follows edit.production.
  'prod.tab_projects': 'page.production',
  'prod.tab_missing_extra': 'page.production',
  'prod.tab_direct_orders': 'page.production',
  'prod.view_money': 'page.production',
  'prod.export': 'page.production',
  'prod.edit_status': 'edit.production',
  'prod.edit_rows': 'edit.production',
  'prod.delete_rows': 'edit.production',
  'prod.edit_projects': 'edit.production',
  'prod.edit_project_no': 'edit.production',
  'prod.create_cases': 'edit.production',
  'prod.todo': 'edit.production',
  'prod.groups': 'edit.production',
  'prod.half': 'edit.production',
  'stock.view_prices': 'page.management',
  'stock.edit': 'page.management',
};

/** Sales pages were guarded by these lists in code (app/(platform)/leads, sales-*); they stay the default. */
export const PAGE_LEGACY_ROLES: Record<string, string[]> = {
  // Payments (the accounting sheet) is filled in by accounting; the GM can change it too.
  'edit.payments': ['general_manager', 'accountant', 'accounting'],
  // IT: who closes tickets and keeps the equipment list — the same two roles that saw the IT page.
  'edit.it': ['general_manager', 'ops_manager'],
  // Dashboard card tasks were managed by the key-client admins (lib/keyClients/roles).
  'edit.board_tasks': ['general_manager', 'ops_manager', 'sales_marketing_manager'],
  // Setting a card's Trust PM / T-Lines PM was the key-client admins too.
  'edit.board_assign': ['general_manager', 'ops_manager', 'sales_marketing_manager'],
  // Setting any card's company was the General / Ops managers (a T-Lines PM: their own cards).
  'edit.board_company': ['general_manager', 'ops_manager'],
  // Won deals — no project (migration 172): a new page, the managers first.
  // Standard products for estimates (migration 173): a new list, the managers first.
  'edit.sales_products': ['general_manager', 'ops_manager', 'sales_marketing_manager'],
  // Production Board PO / USD and MULTIPLIER (migration 174): opt-in like the Trust System.
  // Dashboard Archive (migration 175): the GM decides which projects leave the board.
  'edit.board_archive': ['general_manager'],
  // Projects → New project (short form) and Send to Trust: whoever opened projects in practice.
  'edit.project_open': ['general_manager', 'ops_manager', 'tlines_pm', 'sales_marketing_manager'],
  'edit.project_to_trust': ['general_manager', 'ops_manager', 'tlines_pm', 'sales_marketing_manager'],
  'edit.project_required': ['general_manager'],
  // Design → Projects (migration 189): the managers and the design lead first.
  'edit.design': ['general_manager', 'ops_manager', 'design_lead'],
  // Design → Folder matching (migration 190): the GM links projects to Design-server folders.
  'page.design_folders': ['general_manager'],
  'page.design_products': ['general_manager'],
  // Operations → Folder matching (Supply): the GM links projects to their Supply folders.
  'page.supply_folders': ['general_manager'],
  // Design page approval boxes (migration 191): the GM until the GM chooses who signs.
  ...(DESIGN_APPROVALS_ENABLED ? {
    'sign.design_plan_layout': ['general_manager'],
    'sign.design_estimate': ['general_manager'],
    'sign.design_proposal': ['general_manager'],
    'sign.design_dimension_plan': ['general_manager'],
  } : {}),
  // Tasks page (migration 188): the managers and the PMs first; every task: the managers.
  'page.tasks': ['general_manager', 'ops_manager', 'tlines_pm', 'trustlines_pm', 'project_manager', 'pm_millwork', 'pm_ceiling', 'pm_image', 'sales_marketing_manager'],
  'view.all_tasks': ['general_manager', 'ops_manager'],
  // Settings → Task owners (migration 185): the GM decides who handles what.
  'edit.task_owners': ['general_manager'],
  // Partial Shipped (migration 181): the managers first.
  'edit.board_partial_ship': ['general_manager', 'ops_manager'],
  'edit.board_partial_ship_own': ['tlines_pm'],
  // Dashboard stage deadlines (migration 176): the GM, plus the Coordinator (Team) — not every PM.
  'edit.board_timeline': ['general_manager'],
  'prod.view_po': ['general_manager'],
  'prod.view_multiplier': ['general_manager'],
  'page.won_deals': ['general_manager', 'ops_manager'],
  'edit.won_deals': ['general_manager', 'ops_manager'],
  // Deals on the board as their own card (migration 197); Coordinators get it through Team.
  'edit.board_placement': ['general_manager', 'ops_manager'],
  // PF code column in the dashboard card tables for the T-Lines side (GM decision 30/12/2026): code only, no price.
  'view.board_pf_codes': ['general_manager', 'ops_manager', 'tlines_pm'],
  // Dashboard card years (migration 198); Coordinators get it through Team.
  'edit.board_year': ['general_manager', 'ops_manager'],
  // Who could edit the installation plan before it had its own switch (lib/installations/access).
  'edit.installation': ['general_manager', 'ops_manager', 'tlines_pm', 'trustlines_pm'],
  // Deleting a whole project from the Production Board was these roles only.
  'prod.delete_projects': ['general_manager', 'ops_manager'],
  // Renumbering a project (new switch): the same two roles until set separately.
  'prod.edit_project_no': ['general_manager', 'ops_manager'],
  'prod.create_cases': ['general_manager', 'ops_manager'],
  'stock.delete': ['general_manager', 'ops_manager'],
  // ClickUp Review: the people who got the nightly sync's notification.
  'page.clickup_review': ['general_manager'],
  // IT tickets page is new: until a role is switched on in Roles & permissions, only the two
  // full-authority operational roles see it.
  'page.it': ['general_manager', 'ops_manager'],
  'page.sales_web_leads': SALES_INTAKE_ROLES,
  'page.sales_contacts': SALES_INTAKE_ROLES,
  'page.leads': SALES_INTAKE_ROLES,
  'page.sales_clients': SALES_INTAKE_ROLES,
  'view.sales_deal_values': ['general_manager', 'sales_marketing_manager'],
  'edit.crm_fix': ['general_manager'],
  'page.leads_trash': SALES_INTAKE_ROLES,
  'page.sales_tasks': SALES_INTAKE_ROLES,
  'page.sales_handoffs': SALES_HANDOFF_ROLES,
  'page.sales_dashboard': SALES_TEAM_ADMIN_ROLES,
  'page.sales_team': SALES_TEAM_ADMIN_ROLES,
  'page.tlines_dashboard': TLINES_DASHBOARD_ROLES,
  // Dashboard popup: Finance followed who could read project finance (lib/finance/projectTotals).
  'view.card_finance': [...PROJECT_FINANCE_READ_ROLES],
};

/** Keys every role has until an admin switches them off — the popup tabs everyone saw at first. */
// page.my_workspace: personal pages (My meetings and Notifications were open to every signed-in
// person before they moved into My Workspace).
export const PERM_DEFAULT_ON = new Set(['page.my_workspace', 'page.it_requests', 'view.card_deal', 'view.card_finalization', 'view.card_po_pf', 'view.card_production', 'view.card_shipping', 'view.card_installation']);

/** Whether `role` (with its effective permission map) may open the page behind `key`. */
export function pageAllowed(role: string | null | undefined, perms: PermMap | null | undefined, key: string): boolean {
  if (perms?.[DASHBOARD_ONLY_KEY] === true) return key === DASHBOARD_PAGE_KEY;   // migration 168
  if (role === 'general_manager') return true;   // full system-wide authority
  if (!perms) return false;
  if (perms.all === true) return true;
  if (key in perms) return perms[key] === true;
  const parent = PAGE_PARENT[key];
  if (parent) return pageAllowed(role, perms, parent);
  if (PERM_DEFAULT_ON.has(key)) return true;
  const legacy = PAGE_LEGACY_ROLES[key];
  return !!role && !!legacy && legacy.includes(role);
}

/** True when the role hasn't set this page itself and is following its parent / old default. */
export function pageInherited(perms: PermMap | null | undefined, key: string): boolean {
  return !!perms && perms.all !== true && !(key in perms) && hasDefault(key);
}

/** Keys whose "not set" means a default (parent, old role list, or on) rather than off. */
export const hasDefault = (key: string) => key in PAGE_PARENT || key in PAGE_LEGACY_ROLES || PERM_DEFAULT_ON.has(key);

const ALL: PermMap = { all: true };
const on = (...keys: string[]): PermMap => Object.fromEntries(keys.map(k => [k, true]));

const VIEW_ALL_TABS = [
  'view.tab_overview', 'view.tab_plan_layout', 'view.tab_design_proposal', 'view.tab_construction',
  'view.tab_millwork', 'view.tab_shelving', 'view.tab_ceiling', 'view.tab_image', 'view.tab_decoration',
];

const VIEW_INTERNAL_DOCS = ['view.pf', 'view.po', 'view.production_board'];
const PROGRESS_ALL = ['progress.finalization', 'progress.construction', 'progress.production', 'progress.delivery'];

const PAGES_BASIC = ['page.dashboard', 'page.projects', 'page.approvals', 'page.notifications', 'page.settings'];

export const DEFAULT_PERMISSIONS: Record<string, PermMap> = {
  ops_manager: ALL,

  trustlines_pm: on(...PAGES_BASIC, 'page.clients', 'page.customers', 'page.production', 'page.qc', 'page.logistics', 'page.suppliers', 'page.expenses', 'page.dropbox_wizard',
    'edit.projects',
    'sign.trust_pm', ...VIEW_ALL_TABS, ...VIEW_INTERNAL_DOCS, 'view.prices', ...PROGRESS_ALL,
    'notify.approval_request', 'notify.approval_complete', 'notify.revision', 'notify.hold_t'),

  tlines_pm: on(...PAGES_BASIC, 'page.customers',
    'sign.client_pm', ...VIEW_ALL_TABS, 'view.po', ...PROGRESS_ALL,
    'notify.approval_request', 'notify.approval_complete', 'notify.ready'),

  project_manager: on(...PAGES_BASIC, 'page.production', 'edit.projects',
    'sign.trust_pm', ...VIEW_ALL_TABS, ...VIEW_INTERNAL_DOCS, 'view.prices', ...PROGRESS_ALL, 'notify.approval_request'),

  general_manager: ALL,

  designer: on('page.dashboard', 'page.design', 'page.notifications', 'page.settings'),

  design_lead: on('page.dashboard', 'page.design', 'page.projects', 'page.customers',
    'page.notifications', 'page.settings',
    'view.tab_overview', 'view.tab_plan_layout', 'view.tab_design_proposal', 'view.tab_construction',
    'progress.finalization', 'progress.construction', 'notify.approval_request', 'notify.revision'),

  shop_drawer: on('page.dashboard', 'page.design', 'page.projects', 'page.notifications', 'page.settings',
    'view.tab_overview', 'view.tab_construction', 'view.tab_millwork', 'view.tab_shelving',
    'progress.construction', 'notify.approval_request', 'notify.revision'),

  supply_manager: on(...PAGES_BASIC, 'page.clients', 'page.customers', 'page.production', 'page.qc',
    'page.suppliers', 'page.expenses', 'edit.projects', 'edit.production',
    ...VIEW_ALL_TABS, ...VIEW_INTERNAL_DOCS, 'view.prices', ...PROGRESS_ALL,
    'notify.approval_request', 'notify.approval_complete', 'notify.revision'),
  supply_user: on(...PAGES_BASIC, 'page.production', 'page.suppliers', 'edit.production',
    ...VIEW_ALL_TABS, ...VIEW_INTERNAL_DOCS, 'progress.production', 'notify.approval_request'),

  production_user: on(...PAGES_BASIC, 'page.production', 'edit.production',
    'view.tab_overview', 'view.tab_millwork', 'view.tab_shelving', 'view.tab_ceiling', 'view.tab_image',
    'view.tab_decoration', 'view.pf', 'view.production_board', 'progress.production'),

  warehouse_manager: on(...PAGES_BASIC, 'page.production', 'page.logistics', 'edit.production',
    'view.tab_overview', 'view.production_board', 'progress.production', 'progress.delivery',
    'notify.ready'),
  warehouse_user: on(...PAGES_BASIC, 'page.production', 'page.logistics',
    'view.tab_overview', 'view.production_board', 'progress.delivery'),

  production_manager: on(...PAGES_BASIC, 'page.clients', 'page.production', 'edit.production',
    'sign.production_millwork', 'sign.production_ceiling',
    'view.tab_overview', 'view.tab_millwork', 'view.tab_shelving', 'view.tab_ceiling', 'view.tab_image',
    'view.tab_decoration', 'view.pf', 'view.po', 'view.production_board',
    'progress.production', 'progress.delivery', 'notify.approval_request'),

  pm_millwork: on(...PAGES_BASIC, 'page.clients', 'page.production', 'page.qc', 'edit.production',
    'sign.production_millwork',
    'view.tab_overview', 'view.tab_millwork', 'view.tab_shelving', 'view.pf', 'view.po', 'view.production_board',
    'progress.production', 'notify.approval_request'),

  pm_ceiling: on(...PAGES_BASIC, 'page.clients', 'page.production', 'page.qc', 'edit.production',
    'sign.production_ceiling',
    'view.tab_overview', 'view.tab_ceiling', 'view.tab_image', 'view.tab_decoration', 'view.pf', 'view.po', 'view.production_board',
    'progress.production', 'notify.approval_request'),

  accountant: on(...PAGES_BASIC, 'page.production', 'page.suppliers', 'page.expenses',
    'sign.accountant', 'view.tab_overview', 'view.po', 'view.pf', 'view.prices', 'view.production_board',
    'progress.production', 'progress.delivery', 'notify.payment', 'notify.approval_request'),
  accounting: on(...PAGES_BASIC, 'page.production', 'page.suppliers', 'page.expenses',
    'sign.accountant', 'view.tab_overview', 'view.po', 'view.pf', 'view.prices', 'view.production_board',
    'progress.production', 'progress.delivery', 'notify.payment'),

  qc_responsible: on(...PAGES_BASIC, 'page.production', 'page.qc',
    'view.tab_overview', 'view.production_board', 'progress.production', 'progress.delivery'),
  logistics:      on(...PAGES_BASIC, 'page.production', 'page.logistics',
    'view.tab_overview', 'view.production_board', 'progress.delivery', 'notify.ready'),

  sales_marketing_manager: on('page.dashboard', 'page.customers', 'edit.customers', 'page.design'),
  sales_rep:               on('page.dashboard', 'page.customers', 'edit.customers', 'page.design'),

  marketing_pr: on('page.dashboard', 'page.marketing', 'page.marketing_campaigns', 'page.notifications', 'page.settings', 'edit.marketing'),
  marketing_manager: on('page.dashboard', 'page.marketing', 'page.marketing_campaigns', 'page.notifications', 'page.settings', 'edit.marketing'),
};

export function effectivePermissions(roleName: string, stored: PermMap | null | undefined): PermMap {
  // General Manager = full system-wide authority (CLAUDE.md): never narrowed by a saved Roles row.
  if (roleName === 'general_manager') return { all: true };
  if (stored && Object.keys(stored).length) return stored;
  return DEFAULT_PERMISSIONS[roleName] ?? {};
}
