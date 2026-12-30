import { NextResponse } from 'next/server';
import { loadTrustRowsByNumber } from '@/lib/trust/items';
import { requireUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { PROJECT_NO_RE, projectNumber } from '@/lib/keyClients/match';
import { loadCardDetails, moneyLevel } from '@/lib/dashboard/cardDetails';
import { CARD_TAB_PERMS, type CardDeal, type CardProject } from '@/lib/dashboard/cardTabs';
import { viewerHidesTlines } from '@/lib/dashboard/tlinesBoundary';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f-]{36}$/i;

// Dashboard → a card's popup: everything we hold for its project number (read-only).
//   GET ?no=490&kind=trust|opportunity|potential|project&id=<card id>
// → { project, deals, details, allowed }: our project with that number (or the card's own), the
// Potentials / Opportunities with that number or linked to it, and the project's details
// (lib/dashboard/cardDetails: people, dates, production rows, containers, installation, finance).
// Prices are cut on the server: the general manager gets everything, the T-Lines side only PO
// prices, the Trust Lines side only PF. The Trust System's types come with the card itself.
// Open to whoever has the Dashboard page; each tab follows its own switch on the Roles page
// ("Dashboard project popup") — `allowed` lists the ones this role sees, and what it may not see
// isn't sent.
export async function GET(req: Request) {
  const { user, unauth } = await requireUser();
  if (!user) return unauth as NextResponse;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).single();
  const role = (profile as { role?: string } | null)?.role ?? null;
  const perms = await getRolePermissions(admin, role);
  if (!role || !pageAllowed(role, perms, 'page.dashboard')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  // tlines_pm never gets PF fields, vendors, cost or margin (AGENTS.md §2): moneyLevel gives the
  // T-Lines side PO prices only, and loadCardDetails leaves everything else out.
  // The Trust Lines side never gets the T-Lines deal tabs (lib/dashboard/tlinesBoundary).
  const noTlines = await viewerHidesTlines(admin, user.id, role);
  const allowed = Object.entries(CARD_TAB_PERMS)
    .filter(([tab, key]) => pageAllowed(role, perms, key) && !(noTlines && tab === 'deal'))
    .map(([tab]) => tab);
  const level = moneyLevel(role, (perms as { all?: boolean } | null)?.all === true);

  const q = new URL(req.url).searchParams;
  const no = PROJECT_NO_RE.test(q.get('no') ?? '') ? q.get('no')! : null;
  const kind = q.get('kind') ?? '';
  const id = UUID.test(q.get('id') ?? '') ? q.get('id')! : null;

  const sameNo = (code: string | null) => !!no && projectNumber(code) === no;

  // Our project: the card's own, else the one whose code carries the number ("STNE 490").
  const PROJECT_COLS = 'id, code, name, current_stage, site_location, closed_deal_date, est_delivery_date';
  type ProjectRow = { id: string; code: string; name: string; current_stage: string; site_location: string | null; closed_deal_date: string | null; est_delivery_date: string | null };
  let projectRow: ProjectRow | null = null;
  if (kind === 'project' && id) {
    ({ data: projectRow } = await admin.from('projects').select(PROJECT_COLS).eq('id', id).is('deleted_at', null).maybeSingle());
  } else if (no) {
    const { data } = await admin.from('projects').select(PROJECT_COLS).ilike('code', `%${no}%`).is('deleted_at', null).limit(20);
    projectRow = ((data ?? []) as ProjectRow[]).find(p => sameNo(p.code)) ?? null;
  }
  const project: CardProject | null = projectRow && {
    id: projectRow.id, code: projectRow.code, name: projectRow.name, currentStage: projectRow.current_stage,
    site: projectRow.site_location, closedDealDate: projectRow.closed_deal_date, estDeliveryDate: projectRow.est_delivery_date,
  };

  // Deals: same number, linked to the project, or the card itself.
  let deals: CardDeal[] = [];
  // The Contact (company / person) behind the card — its Client Info step.
  let prospectId: string | null = null;
  if (allowed.includes('deal')) {
    const oppOr = [no && `external_project_code.ilike.%${no}%`, project && `project_id.eq.${project.id}`, kind === 'opportunity' && id && `id.eq.${id}`].filter(Boolean).join(',');
    const potOr = [no && `external_project_code.ilike.%${no}%`, kind === 'potential' && id && `id.eq.${id}`].filter(Boolean).join(',');
    type OppRow = { id: string; prospect_id: string | null; title: string | null; brand: string | null; stage: string | null; external_project_code: string | null; external_stage_label: string | null; project_id: string | null; sales_owner_id: string | null; marketing_owner_id: string | null; next_action: string | null; next_action_date: string | null; deadline: string | null; external_created_at: string | null; created_at: string };
    type PotRow = { id: string; prospect_id: string | null; title: string | null; brand: string | null; status: string | null; external_project_code: string | null; external_stage_label: string | null; assigned_to: string | null; to_do_raw: string | null; target_contact_date: string | null; due_date: string | null; external_created_at: string | null; created_at: string };
    const [oppRes, potRes] = await Promise.all([
      oppOr ? admin.from('opportunities').select('id, prospect_id, title, brand, stage, external_project_code, external_stage_label, project_id, sales_owner_id, marketing_owner_id, next_action, next_action_date, deadline, external_created_at, created_at').or(oppOr).is('deleted_at', null).limit(20) : { data: [] },
      potOr ? admin.from('prospect_potentials').select('id, prospect_id, title, brand, status, external_project_code, external_stage_label, assigned_to, to_do_raw, target_contact_date, due_date, external_created_at, created_at').or(potOr).is('deleted_at', null).limit(20) : { data: [] },
    ]);
    const opps = ((oppRes.data ?? []) as OppRow[]).filter(o => o.id === id || (!!project && o.project_id === project.id) || sameNo(o.external_project_code));
    const pots = ((potRes.data ?? []) as PotRow[]).filter(p => p.id === id || sameNo(p.external_project_code));

    prospectId = [...opps, ...pots].find(d => d.id === id)?.prospect_id
      ?? opps.find(o => o.prospect_id)?.prospect_id ?? pots.find(p => p.prospect_id)?.prospect_id ?? null;

    const ownerIds = [...new Set([...opps.map(o => o.sales_owner_id ?? o.marketing_owner_id), ...pots.map(p => p.assigned_to)].filter((v): v is string => !!v))];
    const { data: owners } = ownerIds.length ? await admin.from('profiles').select('id, full_name').in('id', ownerIds) : { data: [] };
    const ownerName = new Map(((owners ?? []) as { id: string; full_name: string | null }[]).map(o => [o.id, o.full_name]));

    deals = [
      ...pots.map(p => ({
        id: p.id, kind: 'potential' as const, title: p.title, brand: p.brand, code: p.external_project_code, stage: p.status, stageLabel: p.external_stage_label,
        owner: p.assigned_to ? ownerName.get(p.assigned_to) ?? null : null, createdAt: p.external_created_at ?? p.created_at,
        nextAction: p.to_do_raw, nextActionDate: p.target_contact_date, dueDate: p.due_date,
      })),
      ...opps.map(o => {
        const ownerId = o.sales_owner_id ?? o.marketing_owner_id;
        return {
          id: o.id, kind: 'opportunity' as const, title: o.title, brand: o.brand, code: o.external_project_code, stage: o.stage, stageLabel: o.external_stage_label,
          owner: ownerId ? ownerName.get(ownerId) ?? null : null, createdAt: o.external_created_at ?? o.created_at,
          nextAction: o.next_action, nextActionDate: o.next_action_date, dueDate: o.deadline,
        };
      }),
    ];
  }

  // The Production table reads the Trust System live (dates, statuses, containers); our own rows when it can't.
  const trustRows = allowed.includes('production') || allowed.includes('po_pf') || allowed.includes('shipping')
    ? await loadTrustRowsByNumber(no ?? null) : null;
  // The PF code alone, for the T-Lines side to see what was sent (Roles page; never a price).
  const pfCodes = pageAllowed(role, perms, 'view.board_pf_codes');
  const details = await loadCardDetails(admin, { projectId: project?.id ?? null, no, level, financeTab: allowed.includes('finance'), trustRows, pfCodes });
  if (!allowed.includes('installation')) details.installs = [];
  if (!allowed.includes('finance')) details.finance = null;

  return NextResponse.json({ project, deals, details, allowed, prospectId });
}
