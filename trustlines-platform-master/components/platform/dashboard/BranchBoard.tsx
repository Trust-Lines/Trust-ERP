'use client';

import { MultiFilter } from '@/components/platform/production/MultiFilter';
import { NO_YEAR, periodLabel, yearMatches, type CardPeriod } from '@/lib/board/cardYear';
import { StatusPill, statusText } from './StatusPill';
import { BoardPrintButton, type ReportData } from './BoardPrint';
import type { ReportColumn, ReportRow, ReportStage } from '@/lib/pdf/BoardReportPdf';
import { formatDate } from '@/lib/formatDate';

/** A board colour (often "var(--board-…)") as a plain colour for the PDF, read from the light theme. */
function printColors(): (c: string | undefined, fallback: string) => string {
  const root = document.documentElement;
  const dark = root.classList.contains('dark');
  if (dark) root.classList.remove('dark');
  const css = getComputedStyle(root);
  const cache = new Map<string, string>();
  const resolve = (c: string | undefined, fallback: string): string => {
    if (!c) return fallback;
    const m = /^var\((--[\w-]+)(?:,\s*([^)]+))?\)$/.exec(c.trim());
    if (!m) return c;
    if (!cache.has(m[1]!)) cache.set(m[1]!, css.getPropertyValue(m[1]!).trim());
    const v = cache.get(m[1]!) || m[2] || '';
    return v ? resolve(v, fallback) : fallback;
  };
  // Read every value now, then put the theme back.
  const done = (c: string | undefined, fallback: string) => resolve(c, fallback);
  queueMicrotask(() => { if (dark) root.classList.add('dark'); });
  return done;
}
import { BOARD_STAGE_LABEL, type StageOverride } from '@/lib/board/stageOverride';
import { opensInTrust, trustOpenWarning } from '@/lib/board/handoverRule';
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertWalker } from '@/components/platform/dataAlerts/AlertWalker';
import { DashboardGantt } from './DashboardGantt';
import {
  AlarmClock, ArrowUpRight, BriefcaseBusiness, ChevronDown, ChevronRight, CircleCheck, Factory, MapPinOff, Pause, Plus, SplitSquareHorizontal, UserRound, UserRoundCheck, Wrench,
} from 'lucide-react';
import { StatTile } from './StatTile';
import { Avatar } from '@/components/ui/avatar';
import { EmptyState } from '@/components/ui/empty-state';
import { PageCrumbs } from '@/components/platform/shared/PageCrumbs';
import { Select as FilterSelect } from '@/components/ui/select';
import { toast } from 'sonner';
import { BoardItemView } from './BoardItemView';
import { BoardArchiveButton } from './BoardArchive';
import { BoardSearch } from './BoardSearch';
import { archiveKey } from '@/lib/board/archive';
import { DeadlineChips, DeadlineStrip } from './BoardDeadlines';
import { timelineChip, type CardTimeline } from '@/lib/board/timeline';
import type { PartialInfo } from '@/lib/board/partialShip';
import { BranchLogo } from './BranchLogo';
import type { TrustItem } from '@/lib/trust/board';
import { SERVICE_LINES } from '@/lib/regions';
import { projectNumber } from '@/lib/keyClients/match';
import { wasInStage, type StageSpell } from '@/lib/board/stageSpell';
import {
  type BoardGantt, type BoardView, COLUMNS_BY_KEY, type ColumnsBy, ColumnsByToggle, DateFilters, GanttToggle, VIEW_KEY, ViewToggle, pmColumns, NOBODY,
} from './BranchBoardControls';
export type { BoardGantt } from './BranchBoardControls';

// Design: Figma "Tlines-Websites" → "Desktop - 17" (node 60:1139) — the 4-branch board that
// replaces the old company-wide dashboard. Each column is one real T-Lines region
// (lib/regions.ts), each row one pipeline stage. Who sees which columns is decided by the
// caller (app/(platform)/dashboard/page.tsx, via lib/access/regionScope) — this component
// only renders whatever columns it's given.
//
// Every card opens its popup in place (BoardItemView) instead of navigating off the dashboard.

export interface BoardCardItem {
  id: string;
  kind: 'project' | 'opportunity' | 'trust';   // trust = a Trust System project (no popup yet)
  badgeTop: string;
  badgeBottom: string;
  title: string;
  subtitle: string | null;
  category: string | null;
  pmName: string | null;
  pmLabel: string;
  /** Installation team shown on the card (set by the board when known). */
  teamName?: string | null;
  /** T-Lines PM of a card without "Assign to" (installation, delivered project). */
  tlinesPmId?: string | null;
  onHold: boolean;
  /** Why the card says On Hold and where to change it (shown on hover and in the pop-up). */
  holdReason?: string | null;
  // Raw yyyy-mm-dd (project: est. delivery, falling back to closed-deal date; opportunity: the
  // date it became an opportunity — ClickUp's own creation date, reliably set, unlike the
  // often-blank expected_close_date) — kept separate from dateLabel so the date filter can
  // compare it without reparsing the formatted display string.
  dateISO: string | null;
  dateLabel: string | null;
  href: string;
  /** Short line under the address, e.g. which types have a PF code / what hasn't shipped. */
  note?: string | null;
  /** Status chips: the deal's stage, or each Trust type's production status. */
  statuses?: string[];
  /** Trust cards: per type, the rows' statuses as written in the Trust System — coloured like the Excel. */
  statusChips?: { type: string; statuses: string[] }[];
  /** The card's two people for the stage it's in (board_assignees, per stage): the Trust PM
   *  (userId) and the T-Lines PM (tlinesUserId). */
  assign?: { kind: string; stage: string; label: string; userId: string | null; tlinesUserId?: string | null };
  /** The project number ("490") — the popup gathers everything we hold for it. */
  projectNo?: string | null;
  /** The Trust System's types for that number (PO + PF, Production, Shipping tabs). */
  trustItems?: TrustItem[] | null;
  /** The client this card belongs to, for the "Accounts" view (key client, else its own name). */
  account?: { key: string; name: string };
  /** Which of our companies it is (SERVICE_LINES value: store_maker / premium_store_fitout / design_build). */
  company?: string | null;
  /** yyyy-mm-dd the deal closed (our project's closed_deal_date, by project number) — "Deal Closed" filter. */
  closedISO?: string | null;
  /** Where the board took this card's stage from (Trust System, a Sales deal, the installation plan…). */
  source?: string;
  /** A PM put the project in this stage by hand (board_stage_overrides, 166). */
  override?: StageOverride;
  /** With an override: the section the board would have put it in by itself. */
  autoStage?: string;
  /** yyyy-mm-dd the installation starts (T-Lines PM → Installation's planned start for the number). */
  installDate?: string | null;
  /** Its column's region (for a new installation plan row). */
  regionCode?: string;
  /** The card's branch on its face: "SE" in that branch's board colour (the column header's). */
  region?: { short: string; color: string };
  /** Partial Shipped (181): this card is the shipped part or the rest of a project, and where its twin is. */
  partial?: PartialInfo;
  /** Stage deadlines (board_timelines, 176): its plan, current deadline and warning. */
  timeline?: CardTimeline;
  /** yyyy-mm-dd the card came into the step it is in now (board_stage_spells, 157). */
  stageSince?: string | null;
  /** yyyy-mm-dd the project went to Trust Lines: the day it was opened in the Trust System. */
  trustSince?: string | null;
  /** A Sales deal put on the board as its own card (board_deal_placements, 197): moves by itself, not by number. */
  placement?: { id: string; code: string };
  /** Which year's project it is (and half): from the Trust System, or typed in on the board (198). */
  period?: CardPeriod | null;
}

/** Who a card is assigned to: its Trust PM, or its T-Lines PM. */
type AssignRole = 'trust_pm' | 'tlines_pm';
const ROLE_LABEL: Record<AssignRole, string> = { trust_pm: 'Trust PM', tlines_pm: 'T-Lines PM' };
/** The stage key a role is stored under (board_assignees.stage): the Trust PM keeps the plain
 *  stage (every assignment made before there were two), the T-Lines PM gets ":tlines_pm". */
const roleStage = (stage: string, role: AssignRole) => (role === 'tlines_pm' ? `${stage}:tlines_pm` : stage);
const assignKey = (item: BoardCardItem, role: AssignRole) =>
  `${item.assign?.kind}:${item.id}:${roleStage(item.assign?.stage ?? '', role)}`;

/** "Assign to" on the cards — every active user, chosen from the design-system Select. */
/** Dragging a card onto another stage (board_stage_overrides, 166). Off when the viewer can't set stages. */
/** Opens a card by its id — a partial shipment's twin. */
const TwinContext = React.createContext<(id: string) => void>(() => {});
/** Columns by Trust Lines PMs: Trust's own view — the card carries a fixed "To Trust" date tile. */
const TrustViewContext = React.createContext(false);
/** The viewer is on the Trust Lines side: no T-Lines PM box, no T Lines Tasks (lib/dashboard/tlinesBoundary). */
const HideTlinesContext = React.createContext(false);
/** Steps T-Lines does before a project reaches Trust Lines: never shown in the Trust Lines PMs view. */
const PRE_TRUST_STAGES = new Set(['opportunity', 'active_opportunity', 'leads']);

const MoveContext = React.createContext<{
  canMove: boolean;
  canSetInstall?: boolean;
  saveInstall?: (item: BoardCardItem, date: string | null) => void;
  dragging: { item: BoardCardItem; from: string } | null;
  setDragging: (d: { item: BoardCardItem; from: string } | null) => void;
  move: (item: BoardCardItem, to: string) => void;
}>({ canMove: false, dragging: null, setDragging: () => {}, move: () => {} });
/** Stages a card can be dragged into (Leads is a list of other people's deals, not a step). */
const MOVABLE_TO = new Set(['opportunity', 'active_opportunity', 'finalization', 'technical', 'to_production', 'in_production', 'shipped', 'ready', 'installation', 'completed']);

const AssignContext = React.createContext<{
  /** Every user, to name whoever is already assigned. */
  options: { value: string; label: string }[];
  /** Who can be picked / filtered by as T-Lines PM: T-Lines PMs only. */
  pmOptions: { value: string; label: string }[];
  /** …and as Trust PM: people with the Trust Lines PM role only. */
  trustPmOptions: { value: string; label: string }[];
  canAssign: boolean;
  assigned: Record<string, string | null>;
  assign: (item: BoardCardItem, role: AssignRole, userId: string | null) => void;
}>({ options: [], pmOptions: [], trustPmOptions: [], canAssign: false, assigned: {}, assign: () => {} });

/** A role's pick list; says so when nobody has that role yet. */
function rolePicks(list: { value: string; label: string }[], role: AssignRole) {
  return list.length ? list : [{ value: '__none', label: role === 'trust_pm' ? 'No Trust PM yet' : 'No T-Lines PM yet', disabled: true }];
}

const UNASSIGNED = '';

function AssignBox({ item, section, role }: { item: BoardCardItem; section: BoardSection; role: AssignRole }) {
  const { options, pmOptions, trustPmOptions, canAssign, assigned, assign } = React.useContext(AssignContext);
  const key = assignKey(item, role);
  const picks = role === 'trust_pm' ? trustPmOptions : pmOptions;
  const saved = role === 'tlines_pm' ? item.assign?.tlinesUserId ?? null : item.assign?.userId ?? null;
  const current = key in assigned ? assigned[key] : saved;
  const name = options.find(o => o.value === current)?.label ?? null;
  // Figma "id-badge" (node 818:12783 / 818:31931): hairline border in the stage tone, text in the
  // stage tone, 6px label over a 9px name.
  return (
    <span
      className="flex min-w-0 max-w-[220px] flex-1 flex-col justify-center gap-0.5 rounded-[6px] border border-solid px-2.5 py-1.5 leading-normal"
      style={{ borderColor: section.accent, color: section.accent }}
      onClick={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}
    >
      <span className="text-[10px] font-medium opacity-80">{ROLE_LABEL[role]}</span>
      {canAssign ? (
        <FilterSelect
          aria-label={`${ROLE_LABEL[role]} for ${item.assign?.label ?? ''}`}
          options={[{ value: UNASSIGNED, label: 'Unassigned' }, ...rolePicks(picks, role),
            // Someone assigned before who no longer has the role: still shown, so the pick isn't lost.
            ...(current && !picks.some(o => o.value === current) ? options.filter(o => o.value === current) : [])]}
          value={current ?? UNASSIGNED}
          onValueChange={v => assign(item, role, v || null)}
          className="h-auto min-h-0 gap-0.5 border-0 bg-transparent p-0 text-[13px] font-semibold leading-normal text-[inherit] hover:border-0 dark:border-0 dark:bg-transparent dark:p-0 dark:text-[inherit] [&_svg]:size-3.5"
        />
      ) : (
        <span className="truncate text-[13px] font-semibold">{name ?? 'Unassigned'}</span>
      )}
    </span>
  );
}

/** Companies filter: our own companies (lib/regions SERVICE_LINES), All Companies first, and
 *  "No company" for cards nothing tells us the company of (blank ClickUp Industry, Trust-only). */
const NO_COMPANY = '__none';
const COMPANY_OPTIONS = [
  { value: '', label: 'All Companies' },
  ...SERVICE_LINES.map(s => ({ value: s.value, label: s.label })),
  { value: NO_COMPANY, label: 'No company' },
];

/** A deal with no card on the board (a data alert's record): its popup still opens, under this stage. */
const OFF_BOARD: BoardSection = {
  key: 'none', label: 'Not on the board', accent: 'var(--status-t7-fg)', bg: 'var(--status-t7-bg)', items: [], emptyLabel: '',
};
function offBoardItem(deal: { id: string; kind: 'opportunity' | 'potential' }, title: string, sub: string | null, projectNo: string | null): BoardCardItem {
  // With its number the popup offers Stage, so a PM can put the project on the board from here.
  return {
    projectNo,
    id: deal.id, kind: 'opportunity', badgeTop: projectNo ? `#${projectNo}` : '', badgeBottom: '', title, subtitle: sub, category: null,
    pmName: null, pmLabel: '', onHold: false, dateISO: null, dateLabel: null, href: '',
    assign: { kind: deal.kind, stage: '', label: '', userId: null },
  };
}

export interface BoardSection {
  key: string;
  label: string;
  accent: string;   // text, dot + badges
  labelColor?: string; // section heading, when it differs from accent
  bg: string;        // section tint
  /** Strong shade in both themes — fills under white text (stage bar, badges). */
  solid?: string;
  items: BoardCardItem[];
  emptyLabel: string;
}

export interface BoardColumn {
  regionCode: string;
  /** A person's column (PM columns): photo, name, role and card count in the header. */
  person?: { userId: string | null; subtitle: string };
  /** Shown in the Columns menu (e.g. "T-Lines North East"). */
  name?: string;
  logoSrc: string;
  logoCode: string;
  headerColor: string;
  /** Secondary account-strip colour from the Figma branch palette. */
  accountAltColor?: string;
  sections: BoardSection[];
  /** A text header instead of the branch logo (the Trust Lines dashboard's stage columns). */
  title?: string;
}

/** "2026-05-26" → ["MAY", "26", "2026"] for the card's date tile (no time-zone shift). */
/** "Nov 21, 2026" from yyyy-mm-dd. */
function fmtShort(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : formatDate(d);
}

function dateParts(iso: string | null): [string, string, string] | null {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const month = new Date(Date.UTC(+m[1], +m[2] - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase();
  return [month, m[3], m[1]];
}

function PeopleBox({ label, name, color }: { label: string; name: string; color: string }) {
  return (
    <span className="flex min-w-0 max-w-[150px] flex-col rounded-[4px] border-[0.5px] border-solid px-1.5 py-0.5 leading-normal" style={{ borderColor: color }} title={name}>
      <span className="text-[6px]">{label}:</span>
      <span className="truncate text-[9px] font-semibold">{name}</span>
    </span>
  );
}

/** "Columbia,1332 Broad River Rd ,SC" → "Columbia, 1332 Broad River Rd, SC" (City, Address, State as written, tidied). */
function siteLine(raw: string): string {
  return raw.split(',').map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean).join(', ');
}

function Card({ item, section, onOpen }: {
  item: BoardCardItem; section: BoardSection; onOpen: OpenCard;
}) {
  // Cards hold the Assign to dropdown, so no card is a <button> (a control can't sit inside one).
  // Figma card (node 818:12773 / 818:12797): stage tint (grey when On Hold), number badge in the
  // stage tone beside a 16px title, people boxes, 10px address, and a white tile on the right
  // with the date (MAY / 26 / 2026) or "On Hold".
  // Late (a step past its deadline, or an installation date that can't be made): the card keeps
  // its stage colour and gets a red alarm by its number.
  const late = item.timeline?.status === 'late';
  const fg = section.accent;
  const tint = section.bg;
  const openTwin = React.useContext(TwinContext);
  const since = dateParts(item.stageSince ?? null);
  const trustView = React.useContext(TrustViewContext);
  const hideTlines = React.useContext(HideTlinesContext);
  const toTrust = dateParts(item.trustSince ?? null);
  const fit = React.useContext(CardFitContext);
  const { canMove, dragging, setDragging } = React.useContext(MoveContext);
  // A shipped part has no stage of its own to move: it follows its shipment.
  const movable = canMove && !!item.projectNo && MOVABLE_TO.has(section.key) && item.partial?.role !== 'part';
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={movable}
      onDragStart={movable ? e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.projectNo ?? ''); setDragging({ item, from: section.key }); } : undefined}
      onDragEnd={movable ? () => setDragging(null) : undefined}
      data-dragging={dragging?.item.id === item.id && dragging.item.kind === item.kind ? '' : undefined}
      // Board search (BoardSearch): what the card can be found by — number, name, address.
      data-card-search={[item.badgeTop, item.badgeBottom, item.projectNo, item.title, item.subtitle].filter(Boolean).join(' ').toLowerCase()}
      // Clients Opportunity cards hold little (no Trust rows yet): a shorter, fixed height.
      className={`flex w-full cursor-pointer items-stretch justify-between gap-2 overflow-hidden rounded-[4px] px-1.5 py-2.5 text-left ${section.key === 'opportunity' || section.key === 'active_opportunity' ? 'md:h-[min(190px,var(--board-card-h,284px))]' : 'md:h-[var(--board-card-h,284px)]'} transition-[filter,box-shadow,opacity] data-[dragging]:opacity-40 data-[flash]:animate-pulse data-[flash]:shadow-[0_0_0_4px_var(--status-t7-fg),0_0_18px_4px_var(--status-t7-fg)] hover:shadow-[0_2px_8px_rgba(0,0,0,0.10)] hover:brightness-[0.98] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ui-focus-ring`}
      style={{ background: item.onHold ? 'var(--board-hold-bg)' : tint, color: fg }}
      data-late={late ? '' : undefined}
      onClick={() => onOpen(item, section)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(item, section); } }}
    >
      <span data-card-body className="flex min-w-0 flex-1 flex-col gap-2 overflow-hidden">
        <span className="flex min-w-0 shrink-0 items-center gap-1.5">
          <span
            className="flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-[4px] px-1.5 py-0.5 text-[14px] font-medium leading-normal"
            style={{ background: fg, color: tint }}
          >
            {[item.badgeTop, item.badgeBottom].filter(Boolean).join(' ')}
          </span>
          {late && (
            <span role="img" aria-label={`Late: ${timelineChip(item.timeline) ?? 'behind its deadline'}`} title={timelineChip(item.timeline) ?? 'Late'}
              className="flex size-7 shrink-0 animate-pulse items-center justify-center rounded-full"
              style={{ background: 'var(--status-t10-fg)', color: 'var(--status-t10-bg)' }}>
              <AlarmClock size={16} strokeWidth={2.25} aria-hidden />
            </span>
          )}
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-[16px] font-bold leading-[1.1]">{item.title}</span>
            {/* The project itself: City, Address, State — readable, right under the client. */}
            {item.subtitle && <span className="truncate text-[13px] font-semibold leading-[1.3]" title={siteLine(item.subtitle)}>{siteLine(item.subtitle)}</span>}
            {item.category && <span className="truncate text-[12px] font-medium leading-normal">{item.category}</span>}
          </span>
          {(item.region || item.period) && (
            <span className="ml-auto flex shrink-0 flex-col items-end gap-1 self-start">
              {item.region && (
                <span title={`Branch: ${item.region.short}`}
                  className="flex h-6 items-center justify-center rounded-[4px] px-2 text-[13px] font-bold leading-none text-white"
                  style={{ background: item.region.color }}>
                  {item.region.short}
                </span>
              )}
              {/* Which year's project: from the Trust System, or typed in on the board (198). */}
              {item.period && (
                <span className="whitespace-nowrap text-[11px] font-semibold leading-none"
                  title={item.period.source === 'trust' ? 'Year and half from the Trust System' : 'Year set on the board'}>
                  {periodLabel(item.period)}
                </span>
              )}
            </span>
          )}
        </span>
        {/* Put here by a PM (board_stage_overrides), not worked out by the board. */}
        {(item.override || item.timeline || (item.trustSince && !trustView)) && (
        <span className="flex h-4 min-w-0 shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap">
        {item.override && (
          <span className="inline-flex h-4 w-fit shrink-0 items-center rounded-full border border-current px-1.5 text-[10px] font-semibold leading-none"
            title={`Set by ${item.override.setByName ?? "a PM"}${item.override.note ? ` — ${item.override.note}` : ""}`}>
            PM set
          </span>
        )}
        {item.trustSince && !trustView && (
          <span className="inline-flex h-4 w-fit shrink-0 items-center rounded-full px-1.5 text-[10px] font-semibold leading-none"
            style={{ background: fg, color: tint }}
            title={`Went to Trust Lines on ${item.trustSince} (opened in the Trust System)`}>
            To Trust · {fmtShort(item.trustSince)}
          </span>
        )}
        <DeadlineChips timeline={item.timeline} />
        </span>
        )}
        {item.partial && (
          // The other part of the same project: where it is; a click opens its card.
          <button type="button"
            onClick={e => { e.stopPropagation(); openTwin(item.partial!.twinId); }} onKeyDown={e => e.stopPropagation()}
            title={item.partial.role === 'part' ? 'Open the rest of this project' : 'Open the shipped part of this project'}
            className="inline-flex h-5 w-fit max-w-full shrink-0 cursor-pointer items-center gap-1 overflow-hidden whitespace-nowrap rounded-full border border-dashed border-current bg-transparent px-1.5 text-[10px] font-semibold leading-none hover:brightness-110">
            <SplitSquareHorizontal size={11} aria-hidden className="shrink-0" />
            <span className="truncate">
              {item.partial.role === 'part' ? 'Part shipped' : 'Partly shipped'} · other part: {item.partial.twinStageLabel ?? 'not on your board'}
            </span>
            <ArrowUpRight size={11} aria-hidden className="shrink-0" />
          </button>
        )}
        {item.statusChips && item.statusChips.length > 0 ? (
          // Per type, each status in the Excel colours; a status opens the card on those rows.
          <span className="flex min-w-0 shrink-0 flex-col items-start gap-1">
            {statusRows(item, fit).map(g => (
              <span key={g.key} title={`${g.type}: ${g.all.map(statusText).join(', ')}`}
                className="inline-flex h-5 max-w-full items-center gap-1 overflow-hidden whitespace-nowrap rounded-full py-0.5 pl-2 pr-0.5 text-[10px] font-semibold leading-none" style={{ background: fg, color: tint }}>
                <span className="shrink-0">{g.type}</span>
                {g.statuses.map(st => (
                  <button
                    key={st} type="button" title={`Open ${g.type} · ${statusText(st)} rows`}
                    onClick={e => { e.stopPropagation(); onOpen(item, section, { type: g.type, status: st }); }}
                    onKeyDown={e => e.stopPropagation()}
                    className="cursor-pointer rounded-full border-0 bg-transparent p-0 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-ui-focus-ring"
                  >
                    <StatusPill status={st} small />
                  </button>
                ))}
              </span>
            ))}
          </span>
        ) : item.statuses && item.statuses.length > 0 && (
          <span className="flex h-4 min-w-0 shrink-0 gap-1 overflow-hidden whitespace-nowrap">
            {item.statuses.map(s => (
              <span key={s} className="inline-flex h-4 shrink-0 items-center rounded-full px-1.5 text-[10px] font-semibold leading-none"
                style={{ background: fg, color: tint }}>
                {s}
              </span>
            ))}
          </span>
        )}
        <span className="mt-auto flex min-w-0 shrink-0 flex-col gap-1.5">
        {item.assign ? (
          <span className="flex w-full min-w-0 items-stretch gap-2">
            <AssignBox item={item} section={section} role="trust_pm" />
            {!hideTlines && <AssignBox item={item} section={section} role="tlines_pm" />}
          </span>
        ) : (item.pmName || item.teamName) && (
          // Figma card people boxes (818:30410): side by side, 6px label over a 9px name.
          <span className="flex min-w-0 items-center gap-1.5">
            {item.pmName && <PeopleBox label={item.pmLabel} name={item.pmName} color={fg} />}
            {item.teamName && <PeopleBox label="Team" name={item.teamName} color={fg} />}
          </span>
        )}
        {item.note && <span className="block min-w-0 truncate text-[10px] font-bold leading-normal" title={item.note}>{item.note}</span>}
        </span>
      </span>
      {/* One column of tiles, one under the other: since when it is in this step, then installation. */}
      {/* Late: the dates are written in alarm red too. */}
      <span className="flex w-16 shrink-0 flex-col gap-1.5" style={late ? { color: 'var(--status-t10-fg)' } : undefined}>
        {trustView && (
          // Fixed: the day the project went to Trust Lines (opened in the Trust System) — it doesn't move with the stage.
          <span className="flex flex-1 flex-col overflow-hidden rounded-[4px] bg-ui-surface-elevated"
            title={item.trustSince ? `Went to Trust Lines on ${item.trustSince} (opened in the Trust System)` : 'Not opened in the Trust System yet'}>
            <TileHead>To Trust</TileHead>
            <span className="flex flex-1 items-center justify-center px-1 py-1.5">
              {toTrust ? <DateStack parts={toTrust} /> : <span className="text-[13px] font-bold leading-tight">—</span>}
            </span>
          </span>
        )}
        <span className="flex flex-1 flex-col overflow-hidden rounded-[4px] bg-ui-surface-elevated"
          title={item.onHold ? item.holdReason ?? undefined : since ? `In ${section.label} since ${item.stageSince}` : 'Since when it is in this step is not known yet'}>
          <TileHead>Step since</TileHead>
          <span className="flex flex-1 items-center justify-center px-1 py-1.5">
            {item.onHold ? (
              <span className="flex items-center gap-0.5 text-[10px] font-bold leading-normal" style={{ color: 'var(--board-hold-fg)' }}>
                <Pause size={10} aria-hidden /> On Hold
              </span>
            ) : since ? <DateStack parts={since} /> : <span className="text-[13px] font-bold leading-tight">—</span>}
          </span>
        </span>
        {/* The Trust Lines PMs view has no installation date: T-Lines plans the installation. */}
        {!trustView && <InstallTile item={item} />}
      </span>
    </div>
  );
}

/** A date tile's heading: fixed at the top, a line under it, apart from the date. */
function TileHead({ children }: { children: React.ReactNode }) {
  return (
    <span className="block shrink-0 border-b border-current/20 px-1 py-1 text-center text-[9px] font-bold uppercase leading-tight tracking-[0.3px]">
      {children}
    </span>
  );
}

/** A tile's date, centred: MAR / 16 / 2027. */
function DateStack({ parts }: { parts: [string, string, string] }) {
  return (
    <span className="flex flex-col items-center gap-1 whitespace-nowrap text-center">
      <span className="text-[14px] font-bold leading-[12px]">{parts[0]}</span>
      <span className="text-[26px] font-extrabold leading-[22px]">{parts[1]}</span>
      <span className="text-[13px] font-semibold leading-[12px]">{parts[2]}</span>
    </span>
  );
}

/** Card → Installation date: the same tile as the card's date, labelled; click to pick (when allowed). */
function InstallTile({ item }: { item: BoardCardItem }) {
  const { canSetInstall, saveInstall } = React.useContext(MoveContext);
  const ref = React.useRef<HTMLInputElement>(null);
  const editable = !!canSetInstall && !!item.projectNo && !!saveInstall;
  const parts = dateParts(item.installDate ?? null);
  if (!parts && !editable) return null;
  const open = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (!editable) return;
    const el = ref.current;
    if (!el) return;
    try { el.showPicker(); } catch { el.focus(); el.click(); }
  };
  return (
    <span
      role={editable ? 'button' : undefined} tabIndex={editable ? 0 : undefined}
      onClick={open} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } }}
      title={editable ? 'Installation date — click to change (also changes T-Lines PM → Installation)' : 'Installation date (T-Lines PM → Installation)'}
      className={`relative flex flex-1 flex-col overflow-hidden rounded-[4px] bg-ui-surface-elevated ${editable ? 'cursor-pointer hover:brightness-95' : ''}`}
    >
      <TileHead>Install date</TileHead>
      <span className="flex flex-1 items-center justify-center px-1 py-1.5">
        {parts ? <DateStack parts={parts} /> : <span className="text-[13px] font-bold leading-tight">+ Date</span>}
      </span>
      {editable && (
        <input
          ref={ref} type="date" aria-label={`Installation date for #${item.projectNo}`} tabIndex={-1}
          className="pointer-events-none absolute inset-0 opacity-0"
          defaultValue={item.installDate ?? ''}
          onClick={e => e.stopPropagation()}
          onChange={e => saveInstall!(item, e.target.value || null)}
        />
      )}
    </span>
  );
}

/** Open a card on given rows: a type and one of its statuses (from a status chip). */
export type CardFocus = { type: string; status: string };
type OpenCard = (item: BoardCardItem, section: BoardSection, focus?: CardFocus) => void;

// Figma stage block (node 818:12765): a dashed outline in the stage tone around a tinted stage
// bar (dot, uppercase label, count, chevron that opens / closes the stage) and its cards.
function Section({ section, open, onToggle, onOpen, variant = 'stages' }: {
  section: BoardSection; open: boolean; onToggle: () => void; onOpen: OpenCard;
  /** 'account' = a stage inside an account (Figma 818:35938): no dot, 8 px padding, and the
   *  dashed outline only while the stage is open. */
  variant?: 'stages' | 'account';
}) {
  const empty = section.items.length === 0;
  const Chevron = open ? ChevronDown : ChevronRight;
  const fg = section.labelColor ?? section.accent;
  const inAccount = variant === 'account';
  const outlined = !inAccount || open;
  const { dragging, move } = React.useContext(MoveContext);
  const [over, setOver] = React.useState(false);
  const accepts = !!dragging && dragging.from !== section.key && MOVABLE_TO.has(section.key);
  return (
    <div
      className={`flex shrink-0 flex-col gap-2 rounded-[5px] ${outlined || accepts ? 'border border-dashed' : ''} ${accepts && over ? 'ring-2 ring-offset-1' : ''}`}
      style={outlined || accepts ? { borderColor: section.accent, ...(accepts && over ? { ['--tw-ring-color' as string]: section.accent } : {}) } : undefined}
      onDragOver={accepts ? e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!over) setOver(true); } : undefined}
      onDragLeave={accepts ? e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); } : undefined}
      onDrop={accepts ? e => { e.preventDefault(); setOver(false); if (dragging) move(dragging.item, section.key); } : undefined}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={`flex w-full cursor-pointer items-center gap-1 rounded-[4px] border-0 ${inAccount ? 'p-2' : 'px-1 py-2'} text-left transition-[filter] hover:brightness-[0.97] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-ui-focus-ring`}
        style={{ background: section.bg, color: fg }}
      >
        {!inAccount && <span aria-hidden className="size-1 shrink-0 rounded-full" style={{ background: fg }} />}
        <span className="min-w-0 truncate text-[14px] font-semibold uppercase leading-normal">{section.label}</span>
        <span className="flex-1 shrink-0 text-right text-[13px] font-semibold uppercase leading-normal tracking-[1.3px]">{section.items.length}</span>
        <Chevron size={16} aria-hidden className="shrink-0" />
      </button>
      {open && (empty ? (
        <p className="m-0 truncate px-2 pb-2 text-[12px] leading-normal" style={{ color: section.accent }}>
          {section.emptyLabel}
        </p>
      ) : (
        section.items.map(item => <Card key={item.id} item={item} section={section} onOpen={onOpen} />)
      ))}
    </div>
  );
}

type Crumb = { label: string; href: string };
const BOARD_CRUMBS: Crumb[] = [{ label: 'T-Lines PM', href: '/tlines-pm' }, { label: 'Board', href: '/tlines-pm' }];
// Figma "General Manager" page heading (node 767:13860).
const DASHBOARD_CRUMBS: Crumb[] = [{ label: 'General', href: '/dashboard' }, { label: 'Dashboard', href: '/dashboard' }];

function PageHead({ canCreateTask, heading = 'T-Lines PM Board', subheading = 'Keep handoffs moving. Clear the blockers before they affect delivery.', crumbs = BOARD_CRUMBS, dates, newProjectHref = null }: {
  canCreateTask: boolean; heading?: string; subheading?: string; crumbs?: Crumb[];
  /** A date range in the heading, left of the buttons (not used on the dashboard any more). */
  dates?: React.ReactNode;
  /** "+ New project" (Roles page → Open new projects): projects start on the T-Lines side. */
  newProjectHref?: string | null;
}) {
  return (
    <div className="mb-[30px] flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-col gap-[5px] leading-[1.35]">
        <PageCrumbs items={crumbs} />
        <h1 className="m-0 text-[28px] font-semibold leading-[1.35] text-[var(--color-secondary-700)] dark:text-ui-heading">{heading}</h1>
        <p className="m-0 text-[13px] text-ui-body">{subheading}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {dates}
        {newProjectHref && (
          <Link href={newProjectHref} className="inline-flex h-9 items-center gap-2 rounded-[6px] bg-ui-btn-accent px-3 text-[13px] font-semibold text-ui-btn-accent-fg no-underline hover:brightness-95">
            <Plus size={16} aria-hidden /> New project
          </Link>
        )}
        {canCreateTask && (
          <Link href="/tasks?new=1" className="inline-flex h-9 items-center gap-2 rounded-[6px] bg-ui-btn-accent px-3 text-[13px] font-medium text-ui-btn-accent-fg no-underline hover:brightness-95">
            <Plus size={16} aria-hidden /> Create task
          </Link>
        )}
      </div>
    </div>
  );
}

interface AccountGroup { key: string; name: string; count: number; sections: BoardSection[] }

/** One column's cards regrouped by client: most cards first, each keeping the stage order inside. */
function accountGroups(column: BoardColumn): AccountGroup[] {
  const groups = new Map<string, { name: string; count: number; bySection: Map<string, BoardCardItem[]> }>();
  for (const section of column.sections) {
    for (const item of section.items) {
      const key = item.account?.key ?? `n:${item.title.trim().toLowerCase()}`;
      const name = item.account?.name ?? item.title;
      let g = groups.get(key);
      if (!g) { g = { name, count: 0, bySection: new Map() }; groups.set(key, g); }
      g.count += 1;
      const list = g.bySection.get(section.key);
      if (list) list.push(item); else g.bySection.set(section.key, [item]);
    }
  }
  return [...groups.entries()]
    .map(([key, g]) => ({
      key, name: g.name, count: g.count,
      sections: column.sections.filter(s => g.bySection.has(s.key)).map(s => ({ ...s, items: g.bySection.get(s.key)! })),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The account bar's badge: the project number when every card of the client shares one, else
 *  the card count (Figma shows a number like "#SM507" there). */
function accountBadge(group: AccountGroup): string {
  const nos = new Set(group.sections.flatMap(s => s.items.map(i => [i.badgeTop, i.badgeBottom].filter(Boolean).join(' '))));
  return nos.size === 1 ? [...nos][0] : String(group.count);
}

function Account({ group, color, altColor, shade, collapsed, onToggle, onOpen }: {
  group: AccountGroup; color: string; altColor?: string;
  /** Every other bar uses the branch's second Figma colour (818:30797 / 30967 / 31137 / 31309). */
  shade: boolean;
  collapsed: boolean; onToggle: () => void; onOpen: OpenCard;
}) {
  const Icon = collapsed ? ChevronRight : ChevronDown;
  // Figma Accounts view (818:35912): inside an account every stage starts folded; a stage bar
  // opens only its own stage.
  const [open, setOpen] = React.useState<Set<string>>(() => new Set());
  const toggleStage = (key: string) => setOpen(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const bg = shade ? (altColor ?? color) : color;
  const badge = accountBadge(group);
  return (
    <div className="-mx-3 flex shrink-0 flex-col gap-2">
      {/* Figma account bar: full-width flat strip, white number badge in the bar colour, name, chevron. */}
      <button
        type="button" aria-expanded={!collapsed} onClick={onToggle}
        aria-label={`${group.name}, ${group.count} ${group.count === 1 ? 'card' : 'cards'}`}
        className="flex w-full cursor-pointer items-center justify-between gap-2 border-0 p-2 text-left text-white transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ui-focus-ring"
        style={{ background: bg }}
      >
        <span className="flex min-w-0 items-center gap-1">
          <span className="flex h-[18px] shrink-0 items-center justify-center whitespace-nowrap rounded-[4px] bg-white px-1.5 py-0.5 text-[14px] font-medium leading-normal" style={{ color: bg }}>
            {badge}
          </span>
          <span className="min-w-0 truncate text-[12px] font-semibold uppercase leading-normal">{group.name}</span>
        </span>
        <Icon size={16} aria-hidden className="shrink-0" />
      </button>
      {!collapsed && (
        // Its stages, indented behind a thin rail (Figma "Line 156").
        <div className="mx-3 flex gap-2">
          <span aria-hidden className="w-px shrink-0 self-stretch bg-ui-divider" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {group.sections.map(section => (
              <Section key={section.key} variant="account" section={section} open={open.has(section.key)} onToggle={() => toggleStage(section.key)} onOpen={onOpen} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Figma PM column header (845:43825): photo, name over role, card count in a pale chip — on the
 *  column's own colour. The count follows the board filters (the column is already filtered). */
function PersonHeader({ column }: { column: BoardColumn }) {
  const count = column.sections.reduce((n, s) => n + s.items.length, 0);
  const name = column.title ?? column.name ?? '';
  return (
    <span className="flex w-full min-w-0 items-center gap-2 px-5">
      <Avatar userId={column.person?.userId ?? undefined} name={column.person?.userId ? name : undefined}
        className="h-[51px] w-[52px] rounded-[4px] bg-[var(--ui-page-bg)] text-[18px] text-ui-heading" />
      <span className="flex min-w-0 flex-1 flex-col justify-center p-1 text-[var(--color-secondary-50)]">
        <span className="truncate text-[24px] font-semibold leading-normal">{name}</span>
        <span className="truncate text-[12px] font-medium leading-[1.35]">{column.person?.subtitle}</span>
      </span>
      <span className="flex shrink-0 items-center justify-center rounded-[4px] bg-[var(--color-secondary-50)] px-2 py-1 text-[20px] font-medium leading-normal tabular-nums"
        style={{ color: column.headerColor }} aria-label={`${count} cards`}>
        {count}
      </span>
    </span>
  );
}

/** A branch column card with its own scroll box — on /tlines-pm and on /dashboard alike.
 * (2026-11-16 the dashboard briefly expanded every stage down the page instead; that made a long
 * column push everything else off screen, so it scrolls inside the column again.) */
function ColumnShell({ column, children }: { column: BoardColumn; children: React.ReactNode }) {
  // A column is at most one screen tall (screen minus the 80px top bar and a small gap) — a fixed
  // CSS height, never re-measured while the page scrolls, so the page's own length never changes
  // under the wheel. What doesn't fit scrolls inside the column; at its end the wheel carries on
  // to the page (no overscroll-contain), so the page never feels stuck.
  // overflow-y-scroll: the scrollbar track is always there, so a column looks the same whether
  // its stages overflow or not (no width jump when a stage opens).
  return (
    <div className="flex min-h-0 max-h-[calc(100dvh-96px)] flex-col overflow-x-hidden overflow-y-scroll rounded-[16px] border border-ui-divider bg-ui-surface px-2.5 pb-2.5 [scrollbar-width:thin]">
      {/* Logo header stays pinned at the top of its column; only the stages scroll under it.
          The wrapper's own padding + background cover the cards as they pass beneath. */}
      <div className="sticky top-0 z-10 shrink-0 bg-ui-surface pb-2.5 pt-2.5">
        <div className="flex h-[105px] items-center justify-center rounded-[11px] py-[13px]" style={{ background: column.headerColor }}>
          {column.person
            ? <PersonHeader column={column} />
            : column.title
            ? <span className="px-3 text-center text-[20px] font-semibold leading-tight text-white">{column.title}</span>
            // Figma branch header (818:31889): logo block ~116 × 67 px inside the 105 px bar.
            : <BranchLogo code={column.logoCode} />}
        </div>
      </div>
      {children}
    </div>
  );
}

function Column({ column, isOpen, onToggle, onOpen, accounts }: {
  column: BoardColumn; isOpen: (key: string, index: number) => boolean; onToggle: (key: string, index: number) => void; onOpen: OpenCard;
  /** Accounts view: this column's client groups and which ones are folded. */
  accounts?: { groups: AccountGroup[]; expanded: Set<string>; toggle: (key: string) => void } | null;
}) {
  if (accounts) {
    return (
      <ColumnShell column={column}>
        {/* One panel, like the Stages view; Figma 818:35912: 8 px between account bars, which run
            edge to edge of the panel (-mx-3 cancels its side padding). */}
        <div className="flex shrink-0 flex-col gap-2 overflow-hidden rounded-[11px] bg-ui-surface-elevated px-3 pb-3.5 pt-2">
          {accounts.groups.length === 0 ? (
            <p className="m-0 p-1 text-[12px] text-ui-body">No Active Projects</p>
          ) : accounts.groups.map((g, i) => {
            const key = `${column.regionCode}|${g.key}`;
            return (
              <Account key={g.key} group={g} color={column.headerColor} altColor={column.accountAltColor} shade={i % 2 === 0} collapsed={!accounts.expanded.has(key)}
                onToggle={() => accounts.toggle(key)} onOpen={onOpen} />
            );
          })}
        </div>
      </ColumnShell>
    );
  }
  return (
    <ColumnShell column={column}>
      <div className="flex shrink-0 flex-col gap-4 rounded-[11px] bg-ui-surface-elevated px-3 pb-3.5 pt-2">
        {column.sections.map((section, i) => (
          <Section key={section.key} section={section} open={isOpen(`${column.regionCode}:${section.key}`, i)} onToggle={() => onToggle(`${column.regionCode}:${section.key}`, i)} onOpen={onOpen} />
        ))}
      </div>
    </ColumnShell>
  );
}

// Figma "View tabs" (node 572:29189) controls: same look as the Leads page filters.
const FILTER_CLS = 'inline-flex h-9 w-auto shrink-0 cursor-pointer items-center gap-1 rounded-[6px] border border-solid border-[var(--ui-input-border)] bg-ui-input-bg pl-3 pr-2 text-[13px] font-medium leading-normal text-[var(--color-secondary-700)] dark:rounded-[6px] dark:border-[var(--ui-input-border)] dark:bg-ui-input-bg dark:text-ui-heading [&_svg]:size-3.5';
// Columns picked in the Branches dropdown (none = every column), remembered per browser.
const SHOWN_COLS_KEY = 'dashboard.shownColumns.v1';
const AUDIENCE_KEY = 'dashboard.audience.v1';
// Stage filters, remembered per browser: "Hide stages" drops the picked stages, "Show only stages"
// keeps just the picked ones (both picked: the "show only" stages minus the hidden ones).
const STAGE_FILTERS_KEY = 'dashboard.stageFilters.v1';
// Company / Trust PM / T-Lines PM filters, remembered per browser: the board opens the way it was left.
const FILTERS_KEY = 'dashboard.filters.v1';
type Audience = 'clients' | 'leads' | 'both';
/** Step-picker value: cards whose deal closed in the range, whatever step they're in now. */
const DEAL_CLOSED = 'deal_closed';
/** One board column's width (px) on every screen; past the screen's width the board scrolls sideways. */
const BOARD_COL_MIN = 400;
/** How status rows are packed: the room a row has on this screen (px) and the width of a 10px
 *  semibold text. The board measures both in the browser (the cards' real width, the real font);
 *  before that — and on the server — a safe estimate, so the first paint matches. */
interface CardFit { rowPx: number; text: (s: string) => number }
const ESTIMATE_FIT: CardFit = { rowPx: 270, text: s => s.length * 6 };
const CardFitContext = React.createContext<CardFit>(ESTIMATE_FIT);
// Type label: its text + the chip's left padding (8) + the gap (4); a pill: its text + its
// padding (12) + the gap (4). A few px are kept spare so nothing is cut.
const typeWidth = (fit: CardFit, type: string) => fit.text(type) + 12;
const pillWidth = (fit: CardFit, status: string) => fit.text(statusText(status)) + 16;
const ROW_SPARE = 8;

/** Measures the cards' text room and font once mounted, and again when the board is resized. */
function useCardFit(grid: React.RefObject<HTMLDivElement | null>, key: unknown): CardFit {
  const [fit, setFit] = React.useState<CardFit>(ESTIMATE_FIT);
  React.useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return;
    ctx.font = `600 10px ${getComputedStyle(el).fontFamily}`;
    const cache = new Map<string, number>();
    const text = (s: string) => { let w = cache.get(s); if (w === undefined) { w = Math.ceil(ctx.measureText(s).width); cache.set(s, w); } return w; };
    const measure = () => {
      const body = el.querySelector<HTMLElement>('[data-card-body]');
      if (!body) return;
      const rowPx = Math.floor(body.getBoundingClientRect().width);
      if (rowPx > 0) setFit(f => (f.rowPx === rowPx && f.text === text ? f : { rowPx, text }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [grid, key]);
  return fit;
}
/** A card's height without status rows, and what each status row adds (px). */
const CARD_BASE_H = 188;
const CARD_ROW_H = 24;

/** A card's status rows: per type, as many statuses as fit a row ("Millwork · Waiting Payment ·
 *  Ordered · Ready To Receive", then "Millwork · Sent"), so every status is on the card. */
function statusRows(item: BoardCardItem, fit: CardFit): { key: string; type: string; statuses: string[]; all: string[] }[] {
  const room = fit.rowPx - ROW_SPARE;
  return (item.statusChips ?? []).flatMap(g => {
    const rows: { key: string; type: string; statuses: string[]; all: string[] }[] = [];
    let row: string[] = [];
    let used = typeWidth(fit, g.type);
    for (const st of g.statuses) {
      const w = pillWidth(fit, st);
      if (row.length > 0 && used + w > room) {
        rows.push({ key: `${g.type}:${rows.length}`, type: g.type, statuses: row, all: g.statuses });
        row = [];
        used = typeWidth(fit, g.type);
      }
      row.push(st);
      used += w;
    }
    rows.push({ key: `${g.type}:${rows.length}`, type: g.type, statuses: row, all: g.statuses });
    return rows;
  });
}

/** Every card on the board is as tall as the busiest one needs (at least 2 status rows). */
function boardCardHeight(columns: BoardColumn[], fit: CardFit): number {
  let rows = 2;
  for (const c of columns) for (const s of c.sections) for (const i of s.items) rows = Math.max(rows, statusRows(i, fit).length);
  return CARD_BASE_H + rows * CARD_ROW_H;
}

/** The board's date filter state — owned by BranchBoard so the dashboard layout can show it in
 *  the page heading while the board still filters by it. */
function useDateRange(stageOptions: { value: string; label: string }[]) {
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [stage, setStage] = React.useState('');
  return { from, to, stage, stageOptions, onFrom: setFrom, onTo: setTo, onStage: setStage };
}
type DateRange = ReturnType<typeof useDateRange>;

// KPI row of the dashboard: counted from the cards the filters leave on the board.
// Counted like the PMs' PROJECTS PROGRESS sheet: Active = Finalization through Installation (its
// Design Finalization … Installation Scheduled); Clients Opportunity without the On Hold ones (the
// sheet keeps those in a column of their own — shown here under the number).
const COUNT_TILES: { label: string; keys: string[]; icon: React.ReactNode; color: string; onColor: string; holdApart?: boolean }[] = [
  { label: 'Active Projects', keys: ['finalization', 'technical', 'to_production', 'in_production', 'partial_shipped', 'shipped', 'ready', 'installation'], icon: <BriefcaseBusiness strokeWidth={1.5} />, color: 'var(--ui-btn-solid)', onColor: 'var(--ui-surface-elevated)' },
  { label: 'Clients Opportunity', keys: ['opportunity'], holdApart: true, icon: <UserRound strokeWidth={1.5} />, color: 'var(--status-t4-fg)', onColor: 'var(--status-t4-bg)' },
  // Open deals of customers with a closed deal (migration 200).
  { label: 'Active Opportunity', keys: ['active_opportunity'], holdApart: true, icon: <UserRoundCheck strokeWidth={1.5} />, color: 'var(--board-active-opportunity-fg)', onColor: 'var(--board-active-opportunity-bg)' },
  { label: 'In Production', keys: ['to_production', 'in_production', 'partial_shipped', 'shipped'], icon: <Factory strokeWidth={1.5} />, color: 'var(--status-t9-fg)', onColor: 'var(--status-t9-bg)' },
  { label: 'Installation', keys: ['installation'], icon: <Wrench strokeWidth={1.5} />, color: 'var(--status-t6-fg)', onColor: 'var(--status-t6-bg)' },
  { label: 'Completed', keys: ['completed'], icon: <CircleCheck strokeWidth={1.5} />, color: 'var(--color-success-normal)', onColor: 'var(--color-success-light)' },
];

function Board({ columns: regionColumns, onOpen, accounts, byPm: offerPm, lockedPms, dates, datesInBar, kpis, counts = false, pageScroll = false, gantt, stageSpells, salesView = false, archive = false, headActions = null }: {
  columns: BoardColumn[]; onOpen: OpenCard;
  /** Extra buttons next to Print (the "New won deals" alarm). */
  headActions?: React.ReactNode;
  /** Show the Archive button (the "Archive dashboard cards" switch). */
  archive?: boolean;
  /** Sales roles: open on Clients + Leads, without the Trust PM / T-Lines PM filters. */
  salesView?: boolean;
  /** Daily stage history by card ("kind:id"), for the step filter. */
  stageSpells: Record<string, StageSpell[]>;
  /** Dashboard: the "View as Gantt chart" toggle (absent = not offered). */
  gantt?: BoardGantt;
  /** Offer the "Accounts" view. */
  accounts: boolean;
  /** Offer columns by T-Lines PM instead of region. */
  byPm: boolean;
  /** Always columns by Trust Lines PM (no Regions toggle): these people, `first` leading. */
  lockedPms?: { always: string[]; first: string | null };
  dates: DateRange;
  /** Board layout: the date filter sits in this bar (dashboard layout: in the page heading). */
  datesInBar: boolean;
  /** Dashboard layout: KPI tiles between the filter bar and the columns (Figma 767:14785). */
  kpis?: React.ReactNode;
  /** Show the KPI row counted from the filtered cards (dashboard layout). */
  counts?: boolean;
  /** General Manager frame: columns expand in the page and use the Figma 16px gutter. */
  pageScroll?: boolean;
}) {
  // Gantt row → the board's card for that project (the plan's exact label, else its number), so a
  // row opens the same popup a card does. False when the board has no card for it.
  const openByProjectNo = React.useMemo(() => {
    type Hit = { item: BoardCardItem; section: BoardSection };
    const byLabel = new Map<string, Hit>();
    const byNo = new Map<string, Hit>();
    for (const c of regionColumns) for (const section of c.sections) for (const item of section.items) {
      const label = [item.badgeTop, item.badgeBottom].filter(Boolean).join(' ').replace(/^#+s*/, '').toUpperCase();
      if (label && !byLabel.has(label)) byLabel.set(label, { item, section });
      const no = item.projectNo ?? projectNumber(item.badgeTop);
      if (no && !byNo.has(no)) byNo.set(no, { item, section });
    }
    return (projectNo: string) => {
      const label = projectNo.replace(/^#+s*/, '').toUpperCase();
      const no = projectNumber(label);
      const hit = byLabel.get(label) ?? (no ? byNo.get(no) : undefined);
      if (!hit) return false;
      onOpen(hit.item, hit.section);
      return true;
    };
  }, [regionColumns, onOpen]);
  const { from: dateFrom, to: dateTo, stage: pickedStage } = dates;

  // Which of our companies to show ('' = All Companies, the default).
  const [company, setCompany] = React.useState('');
// Clients / Leads / both: Leads (everyone else's open deals) never mix into the client steps
  // unless asked; "Leads" alone shows only the Leads rows. Remembered per browser.
  const [audience, setAudience] = React.useState<Audience>(salesView ? 'both' : 'clients');
  React.useEffect(() => {
    try { const v = localStorage.getItem(AUDIENCE_KEY); if (v === 'clients' || v === 'leads' || v === 'both') setAudience(v); } catch { /* storage blocked */ }
  }, []);
  const changeAudience = (v: Audience) => {
    setAudience(v);
    try { localStorage.setItem(AUDIENCE_KEY, v); } catch { /* storage blocked */ }
  };
  const leadCount = React.useMemo(() => regionColumns.reduce((n, c) => n + (c.sections.find(s => s.key === 'leads')?.items.length ?? 0), 0), [regionColumns]);
  const audienceOptions = React.useMemo(() => [
    { value: 'clients', label: 'Clients' },
    { value: 'leads', label: `Leads (${leadCount})` },
    { value: 'both', label: 'Clients + Leads' },
  ], [leadCount]);

  // People: picked with the PM columns (Columns by T-Lines PMs / Trust Lines PMs → the columns
  // picker). The single "All T-Lines PMs" / "All Trust PMs" filters gave wrong results — removed.
  const { options: people, assigned } = React.useContext(AssignContext);
  const filtersRead = React.useRef(false);
  React.useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(FILTERS_KEY) ?? 'null') as { company?: string } | null;
      if (v) setCompany(v.company ?? '');
    } catch { /* storage blocked */ }
    filtersRead.current = true;
  }, []);
  React.useEffect(() => {
    if (!filtersRead.current) return;
    try { localStorage.setItem(FILTERS_KEY, JSON.stringify({ company })); } catch { /* storage blocked */ }
  }, [company]);
  /** A card's person for a role, as shown on it now (including picks made on this page). A
   *  project card has no Trust PM; its T-Lines PM is the project's own PM. */
  const personOf = React.useCallback((i: BoardCardItem, role: AssignRole): string | null => {
    if (i.assign) {
      const key = assignKey(i, role);
      if (key in assigned) return assigned[key];
      return role === 'tlines_pm' ? i.assign.tlinesUserId ?? null : i.assign.userId;
    }
    if (role === 'tlines_pm' && i.tlinesPmId) return i.tlinesPmId;
    if (role === 'tlines_pm' && i.pmName) return people.find(p => p.label === i.pmName)?.value ?? null;
    return null;
  }, [assigned, people]);

  const [columnsBy, setColumnsBy] = React.useState<ColumnsBy>(lockedPms ? 'trust_pms' : 'regions');
  React.useEffect(() => {
    if (lockedPms) return;
    try {
      const v = localStorage.getItem(COLUMNS_BY_KEY);
      if (offerPm && (v === 'pms' || v === 'trust_pms')) setColumnsBy(v);
    } catch { /* storage blocked */ }
  }, [offerPm, lockedPms]);
  const changeColumnsBy = (v: ColumnsBy) => {
    setColumnsBy(v);
    try { localStorage.setItem(COLUMNS_BY_KEY, v); } catch { /* storage blocked */ }
  };
  // Gantt view: rows are installation-plan projects, so only the Branches pick and the date range
  // apply; the card filters (company, clients/leads, PMs, columns by PM) are hidden meanwhile.
  const router = useRouter();
  const [ganttPending, startGantt] = React.useTransition();
  const showGantt = !!gantt?.active;
  // Optimistic: the chart area shows its loading rows while the server reads the Gantt data.
  const openingGantt = ganttPending && !showGantt;
  const goGantt = () => { if (gantt) startGantt(() => router.push(gantt.href, { scroll: false })); };
  const byPmNow = (offerPm || !!lockedPms) && columnsBy !== 'regions' && !showGantt;
  const columns = React.useMemo(() => {
    if (!byPmNow) return regionColumns;
    const names = new Map(people.map(p => [p.value, p.label]));
    const role: AssignRole = columnsBy === 'trust_pms' ? 'trust_pm' : 'tlines_pm';
    return pmColumns(regionColumns, i => personOf(i, role), id => names.get(id) ?? 'Unknown', role === 'trust_pm' ? 'Trust Lines PM' : 'T-Lines PM', lockedPms);
  }, [byPmNow, columnsBy, regionColumns, people, personOf, lockedPms]);

  // Branches dropdown: the columns picked (none = all) — remembered per browser.
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(SHOWN_COLS_KEY);
      if (raw) setPicked(new Set(JSON.parse(raw) as string[]));
    } catch { /* storage unavailable — show every column */ }
  }, []);
  const changePicked = (next: Set<string>) => {
    setPicked(next);
    try { localStorage.setItem(SHOWN_COLS_KEY, JSON.stringify([...next])); } catch { /* ignore */ }
  };
  const columnOptions = React.useMemo(
    () => columns.map(c => ({ value: c.regionCode, label: c.name ?? c.title ?? c.regionCode })),
    [columns],
  );

  const [hiddenStages, setHiddenStages] = React.useState<Set<string>>(new Set());
  const [onlyStages, setOnlyStages] = React.useState<Set<string>>(new Set());
  // Year filter (board_card_years, 198 / the Trust System's year): which year's projects to show.
  const [years, setYears] = React.useState<Set<string>>(new Set());
  const yearOptions = React.useMemo(() => {
    const all = new Set<number>();
    let none = false;
    for (const c of columns) for (const s of c.sections) for (const i of s.items) { if (i.period) all.add(i.period.year); else none = true; }
    return [...[...all].sort((a, b) => b - a).map(y => ({ value: String(y), label: String(y) })), ...(none ? [{ value: NO_YEAR, label: 'No year' }] : [])];
  }, [columns]);
  React.useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(STAGE_FILTERS_KEY) ?? 'null') as { hide?: string[]; only?: string[] } | null;
      if (v) { setHiddenStages(new Set(v.hide ?? [])); setOnlyStages(new Set(v.only ?? [])); }
    } catch { /* storage blocked — show every stage */ }
  }, []);
  const saveStageFilters = (hide: Set<string>, only: Set<string>) => {
    try { localStorage.setItem(STAGE_FILTERS_KEY, JSON.stringify({ hide: [...hide], only: [...only] })); } catch { /* ignore */ }
  };
  const changeHidden = (next: Set<string>) => { setHiddenStages(next); saveStageFilters(next, onlyStages); };
  const changeOnly = (next: Set<string>) => { setOnlyStages(next); saveStageFilters(hiddenStages, next); };
  // Every stage of the board, in board order (columns share their stages).
  const stageOptions = React.useMemo(() => {
    const seen = new Map<string, string>();
    const trustOnly = byPmNow && columnsBy === 'trust_pms';
    for (const c of columns) for (const sec of c.sections) if (!seen.has(sec.key) && !(trustOnly && PRE_TRUST_STAGES.has(sec.key))) seen.set(sec.key, sec.label);
    return [...seen].map(([value, label]) => ({ value, label }));
  }, [columns, byPmNow, columnsBy]);

  // Stage bars: every stage starts open. Each bar folds / opens only its own stage in its own
  // column — keyed by column + stage.
  const [toggled, setToggled] = React.useState<Record<string, boolean>>({});
  const isOpen = (key: string, _index: number) => toggled[key] ?? true;
  const onToggle = (key: string, _index: number) => setToggled(t => ({ ...t, [key]: !(t[key] ?? true) }));

  const visible = React.useMemo(() => {
    const inRange = (d: string | null) => {
      if (!dateFrom && !dateTo) return true;
      if (!d) return false;
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    };
    const keep = (i: BoardCardItem) =>
      inRange(i.dateISO) && (!company || (company === NO_COMPANY ? !i.company : i.company === company)) && yearMatches(years, i.period);
    const shown = columns.filter(c => picked.has(c.regionCode));
    const today = new Date().toISOString().slice(0, 10);
    const rangeHasToday = (!dateFrom || dateFrom <= today) && (!dateTo || dateTo >= today);
    // A step picked: that step only, as a timeline — its cards now (when the range reaches today,
    // or their own date is in it) plus every card of the column that was in it during the range.
    const stageItems = (column: BoardColumn, s: BoardSection) => {
      const now = s.items.filter(i => rangeHasToday || inRange(i.dateISO) || wasInStage(stageSpells[`${i.kind}:${i.id}`], s.key, dateFrom, dateTo));
      if (!dateFrom && !dateTo) return now;
      const ids = new Set(now.map(i => `${i.kind}:${i.id}`));
      const before = column.sections.filter(o => o.key !== s.key).flatMap(o => o.items)
        .filter(i => { const k = `${i.kind}:${i.id}`; if (ids.has(k) || !wasInStage(stageSpells[k], s.key, dateFrom, dateTo)) return false; ids.add(k); return true; });
      return [...now, ...before];
    };
    const keepPeople = (i: BoardCardItem) => (!company || (company === NO_COMPANY ? !i.company : i.company === company)) && yearMatches(years, i.period);
    // No Leads on the board any more (they live in Sales): a remembered "Leads" choice shows the clients.
    const aud = leadCount ? audience : 'clients';
    const forAudience = (sec: BoardSection) => (aud === 'leads' ? sec.key === 'leads' : aud === 'both' || sec.key !== 'leads');
    // "Leads" alone: only the Leads rows, by their own date (the step picker is for client steps).
    const stage = aud === 'leads' ? '' : pickedStage;
    const trustOnly = byPmNow && columnsBy === 'trust_pms';
    const stageShown = (sec: BoardSection) => !(trustOnly && PRE_TRUST_STAGES.has(sec.key)) && !hiddenStages.has(sec.key) && (!onlyStages.size || onlyStages.has(sec.key));
    return (shown.length ? shown : columns).map(column => ({
      ...column,
      sections: (stage === DEAL_CLOSED
        // Every card whose deal closed in the range, under the step it's in today.
        ? column.sections.filter(forAudience).map(s => ({ ...s, items: s.items.filter(i => !!i.closedISO && inRange(i.closedISO) && keepPeople(i)) }))
        : stage
          ? column.sections.filter(s => s.key === stage).map(s => ({ ...s, items: stageItems(column, s).filter(keepPeople) }))
          : column.sections.filter(forAudience).map(s => ({ ...s, items: s.items.filter(keep) }))).filter(stageShown),
    }))
      // The by-PM "Unassigned" column only shows while the filters leave it a card.
      .filter(c => c.regionCode !== `pm:${NOBODY}` || c.sections.some(s => s.items.length > 0));
  }, [columns, picked, dateFrom, dateTo, pickedStage, stageSpells, company, audience, leadCount, hiddenStages, onlyStages, byPmNow, columnsBy, years]);

  // Stages / Accounts, remembered per browser. Every account starts open; a click folds it.
  const [view, setView] = React.useState<BoardView>('stages');
  React.useEffect(() => {
    try { if (accounts && localStorage.getItem(VIEW_KEY) === 'accounts') setView('accounts'); } catch { /* storage blocked */ }
  }, [accounts]);
  const changeView = (v: BoardView) => {
    setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage blocked */ }
  };
  // Figma Accounts view (818:35501): every account starts folded; a click opens it.
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set());
  const toggleAccount = React.useCallback((key: string) => setExpanded(c => {
    const next = new Set(c);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  }), []);
  const showAccounts = accounts && view === 'accounts';
  const groupsByColumn = React.useMemo(
    () => (showAccounts ? new Map(visible.map(c => [c.regionCode, accountGroups(c)])) : null),
    [showAccounts, visible],
  );
  const allKeys = React.useMemo(
    () => (groupsByColumn ? [...groupsByColumn.entries()].flatMap(([region, gs]) => gs.map(g => `${region}|${g.key}`)) : []),
    [groupsByColumn],
  );
  const allOpen = allKeys.length > 0 && allKeys.every(k => expanded.has(k));
  // One card height for the whole board: the busiest card's status rows all fit.
  const gridRef = React.useRef<HTMLDivElement>(null);
  const fit = useCardFit(gridRef, visible);
  const cardHeight = React.useMemo(() => boardCardHeight(visible, fit), [visible, fit]);
  // Print: the cards on the board now, as report rows (lib/pdf/BoardReportPdf).
  const viewLabel = !byPmNow ? 'Regions' : columnsBy === 'trust_pms' ? 'Trust Lines PMs' : 'T-Lines PMs';
  const getReport = React.useCallback((): ReportData => {
    const names = new Map(people.map(p => [p.value, p.label]));
    const who = (i: BoardCardItem, role: AssignRole) => { const id = personOf(i, role); return id ? names.get(id) ?? '' : ''; };
    // Short dates (11/21/2026) so they fit the sheet's narrow columns.
    const d = (iso: string | null | undefined) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? ''); return m ? `${Number(m[2])}/${Number(m[3])}/${m[1]}` : ''; };
    const rowOf = (i: BoardCardItem): ReportRow => ({
      no: [i.badgeTop, i.badgeBottom].filter(Boolean).join(' '),
      title: i.title,
      address: i.subtitle ? siteLine(i.subtitle) : '',
      types: i.category ?? '',
      branch: i.region?.short ?? '',
      since: d(i.stageSince),
      install: d(i.installDate),
      toTrust: d(i.trustSince),
      trustPm: who(i, 'trust_pm'),
      tlinesPm: who(i, 'tlines_pm'),
      statuses: i.statusChips?.length ? i.statusChips.map(c => `${c.type}: ${c.statuses.map(statusText).join(', ')}`).join(' · ') : (i.statuses ?? []).join(', '),
      deadline: timelineChip(i.timeline) ?? '',
      note: [i.onHold ? i.holdReason : null, i.note].filter(Boolean).join(' — '),
      hold: i.onHold, late: i.timeline?.status === 'late',
    });
    const colName = (c: BoardColumn) => c.person ? (c.title ?? c.name ?? c.regionCode) : (c.name ?? c.title ?? c.regionCode);
    const color = printColors();
    const stageMap = new Map<string, ReportStage>();
    for (const c of visible) for (const sec of c.sections) {
      if (!stageMap.has(sec.key)) stageMap.set(sec.key, { key: sec.key, label: sec.label, bg: color(sec.bg, '#eef1f6'), fg: color(sec.labelColor ?? sec.accent, '#1f2a3d') });
    }
    const reportColumns: ReportColumn[] = visible.map(c => ({
      name: colName(c),
      sub: c.person?.subtitle ?? '',
      color: color(c.headerColor, '#1f2a3d'),
      sections: Object.fromEntries(c.sections.map(sec => [sec.key, sec.items.map(i => rowOf(i))])),
    }));
    const shownCols = visible.length === columns.length ? `all ${viewLabel === 'Regions' ? 'branches' : 'PMs'}` : visible.map(colName).join(', ');
    const subtitle = [
      shownCols,
      company ? COMPANY_OPTIONS.find(o => o.value === company)?.label : null,
      onlyStages.size ? `only: ${stageOptions.filter(o => onlyStages.has(o.value)).map(o => o.label).join(', ')}` : null,
      hiddenStages.size ? `hidden: ${stageOptions.filter(o => hiddenStages.has(o.value)).map(o => o.label).join(', ')}` : null,
      dateFrom || dateTo ? `dates ${dateFrom || '…'} – ${dateTo || '…'}` : null,
    ].filter(Boolean).join(' · ');
    return { columns: reportColumns, stages: [...stageMap.values()], subtitle };
  }, [visible, columns, people, personOf, company, onlyStages, hiddenStages, stageOptions, dateFrom, dateTo, viewLabel]);
  const collapseAll = groupsByColumn && allKeys.length > 0
    ? { label: allOpen ? 'Collapse all' : 'Expand all', run: () => setExpanded(allOpen ? new Set() : new Set(allKeys)) }
    : null;

  return (
    <div className="flex flex-col gap-2">
      {/* Every board filter sits here, right above the columns. Dashboard: Figma "View tabs" (818:31781). */}
      <div className={`flex min-h-12 flex-wrap items-center justify-between gap-2.5 rounded-[8px] bg-ui-surface px-2 py-1.5${datesInBar ? '' : ' border border-ui-divider'}`}>
        <div className="flex flex-wrap items-center gap-2.5">
          {gantt && <GanttToggle gantt={gantt} pending={ganttPending} onGo={goGantt} />}
          {/* Gantt rows are installation-plan projects: only Branches + dates apply, the card filters hide. */}
          {!showGantt && (
            <>
              {offerPm && !lockedPms && <ColumnsByToggle by={columnsBy} onBy={changeColumnsBy} />}
              {accounts && <ViewToggle view={view} onView={changeView} />}
              <FilterSelect aria-label="Companies" value={company} options={COMPANY_OPTIONS} onValueChange={v => setCompany(v ?? '')} className={FILTER_CLS} />
              {leadCount > 0 && <FilterSelect aria-label="Clients or leads" value={audience} options={audienceOptions} onValueChange={v => changeAudience((v || 'clients') as Audience)} className={FILTER_CLS} />}
              <MultiFilter label="Hide stages" options={stageOptions} selected={hiddenStages} onChange={changeHidden} searchPlaceholder="Search stages..." />
              <MultiFilter label="Show only stages" options={stageOptions} selected={onlyStages} onChange={changeOnly} searchPlaceholder="Search stages..." />
              {yearOptions.length > 0 && <MultiFilter label="Year" options={yearOptions} selected={years} onChange={setYears} searchPlaceholder="Search years..." />}
            </>
          )}
          <MultiFilter label={!byPmNow ? 'Branches' : columnsBy === 'trust_pms' ? 'Trust Lines PM columns' : 'T-Lines PM columns'} options={columnOptions} selected={picked} onChange={changePicked} />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {datesInBar && <DateFilters {...dates} />}
          {!showGantt && <BoardSearch />}
          {!showGantt && headActions}
          {!showGantt && <BoardPrintButton getData={getReport} viewLabel={viewLabel} />}
          {archive && !showGantt && <BoardArchiveButton />}
          {collapseAll && !showGantt && (
            <button type="button" onClick={collapseAll.run}
              className="h-9 rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-3 text-[13px] font-medium text-ui-body hover:text-ui-heading">
              {collapseAll.label}
            </button>
          )}
        </div>
      </div>
      {/* Figma 818:31780: 16 px between filter bar, KPI row and columns (gap-2 + my-2). */}
      {(showGantt || openingGantt) ? (
        <div className="mt-2">
          <DashboardGantt
            data={openingGantt ? null : gantt?.data ?? null}
            branches={regionColumns.filter(c => picked.has(c.regionCode)).map(c => c.logoCode).filter(Boolean)}
            from={dateFrom} to={dateTo}
            onOpen={openByProjectNo}
          />
        </div>
      ) : (<>
      {(counts || kpis) && (
        <div className="my-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none">
          {counts && COUNT_TILES.map(t => {
            const items = visible.flatMap(c => c.sections.filter(s => t.keys.includes(s.key)).flatMap(s => s.items));
            const held = t.holdApart ? items.filter(i => i.onHold).length : 0;
            return <StatTile key={t.label} compact label={t.label} value={items.length - held} icon={t.icon} sub={held ? `+ ${held} on hold · cards shown with the filters above` : 'Cards shown with the filters above'} color={t.color} onColor={t.onColor} />;
          })}
          {kpis}
        </div>
      )}
      {/* items-start: columns must NOT stretch to match the tallest one (grid's default).
          Every column keeps one fixed width (BOARD_COL_MIN) on every screen: a wide screen spreads
          them out, a smaller one scrolls sideways (scrollbar / Shift + wheel) instead of squeezing the
          cards. Phones stack the columns. */}
      <TrustViewContext.Provider value={byPmNow && columnsBy === 'trust_pms'}>
      <CardFitContext.Provider value={fit}>
      <div
        ref={gridRef}
        className={byPmNow
          ? `grid items-start overflow-x-auto pb-2 [grid-template-columns:repeat(var(--board-cols),minmax(var(--board-col-min),1fr))] ${pageScroll ? 'gap-4' : 'gap-2.5'}`
          : `grid grid-cols-1 items-start md:overflow-x-auto md:pb-2 md:[grid-template-columns:repeat(var(--board-cols),minmax(var(--board-col-min),1fr))] ${pageScroll ? 'gap-4' : 'gap-2.5'}`}
        style={{ '--board-cols': visible.length, '--board-col-min': `${BOARD_COL_MIN}px`, '--board-card-h': `${cardHeight}px` } as React.CSSProperties}
      >
        {visible.map(column => (
          <Column
            key={column.regionCode} column={column} isOpen={isOpen} onToggle={onToggle} onOpen={onOpen}
            accounts={groupsByColumn ? { groups: groupsByColumn.get(column.regionCode) ?? [], expanded, toggle: toggleAccount } : null}
          />
        ))}
      </div>
      </CardFitContext.Provider>
      </TrustViewContext.Provider>
      </>)}
    </div>
  );
}

export function BranchBoard({ columns, stageSpells = {}, salesView = false, assignees, canEdit, canCreateTask, top, trustError, users = [], canAssign = false, canEditTrustTasks = false, canSetStage = false, canSetInstallDate = false, canArchive = false, canEditTimeline = false, canSetYear = false, canPartialShip = false, hideTlines = false, lockedPms, countTiles = true, heading, subheading, accounts = false, byPm = false, layout = 'board', kpis, companyEdit = 'none', gantt, meId = null, newProjectHref = null, headActions = null }: {
  /** Extra buttons next to Print (the "New won deals" alarm). */
  headActions?: React.ReactNode;
  /** "+ New project" in the heading, when the person may open projects. */
  newProjectHref?: string | null;
  /** /dashboard only: the "View as Gantt chart" toggle and, while it shows, its data. */
  gantt?: BoardGantt;
  /** 'dashboard' = Figma "General Manager" (767:13745) on /dashboard: General / Dashboard crumbs,
   *  date range in the heading, KPI tiles under the filter bar. 'board' = /tlines-pm as before. */
  layout?: 'board' | 'dashboard';
  /** Dashboard layout only: the KPI row. */
  kpis?: React.ReactNode;
  /** Offer the "Accounts" view: each column's cards grouped by client, biggest client first. */
  accounts?: boolean;
  /** Offer "T-Lines PMs" columns: one column per T-Lines PM instead of per region. */
  byPm?: boolean;
  /** Trust Lines PMs: always one column per Trust Lines PM (themselves first), no Regions view. */
  lockedPms?: { always: string[]; first: string | null };
  /** The T-Lines count tiles (Active Projects, Clients Opportunity…); off on the Trust Lines board. */
  countTiles?: boolean;
  /** Page title / sub-line (the Trust Lines dashboard has its own). */
  heading?: string;
  subheading?: string;
  columns: BoardColumn[];
  /** Daily stage history by card ("kind:id", migration 157) — the step + From / To filter. */
  stageSpells?: Record<string, StageSpell[]>;
  /** Everyone who can be picked in a Trust card's "Assign to", and whether this viewer may. */
  users?: { id: string; full_name: string; role?: string | null; side?: 't_lines' | 'trust_lines' | null }[];
  /** Sales roles: Clients + Leads first, no PM filters. */
  salesView?: boolean;
  canAssign?: boolean;
  /** Add / change the card's meeting tasks (T Lines / Trust Lines Tasks). */
  canEditTrustTasks?: boolean;
  /** Trust Lines side viewer: T-Lines data left out (lib/dashboard/tlinesBoundary). */
  hideTlines?: boolean;
  /** Move a project to another stage by hand (board_stage_overrides): dashboard managers and PMs. */
  canSetStage?: boolean;
  /** Set a card's installation date (writes T-Lines PM → Installation): who may edit that plan. */
  canSetInstallDate?: boolean;
  /** Archive cards and see the archive (Roles page → "Archive dashboard cards"; GM until set). */
  canArchive?: boolean;
  /** Make a project Priority / change its step times (Roles page → "Set project deadlines"). */
  canEditTimeline?: boolean;
  /** Dashboard card → Year (board_card_years, 198). */
  canSetYear?: boolean;
  /** Dashboard card → Partial shipped: every project, or only the person's own (Roles page). */
  canPartialShip?: 'all' | 'own' | false;
  /** Who may set a card's company in its popup: 'any' always, 'empty' only when it has none. */
  /** The viewer's id (task lists: an assignee may tick their own task done). */
  meId?: string | null;
  companyEdit?: 'any' | 'empty' | 'none';
  /** Why the Trust System sections are empty, when it couldn't be read. */
  trustError?: string | null;
  canCreateTask: boolean;
  /** Greeting, My Tasks and KPIs: they sit between the page heading and the board. */
  top: React.ReactNode;
  // Same "marketingAssignees" list /leads passes into this popup (profiles that can own an
  // opportunity) and the same canEdit gate that page computes from the viewer's role — both
  // decided server-side in app/(platform)/dashboard/page.tsx, not guessed here.
  assignees: { id: string; full_name: string }[];
  canEdit: boolean;
}) {
  const [open, setOpen] = React.useState<{ item: BoardCardItem; section: BoardSection; focus?: CardFocus; dealFocus?: { id: string; kind: 'opportunity' | 'potential' } | null; notes?: boolean } | null>(null);
  const [assigned, setAssigned] = React.useState<Record<string, string | null>>({});
  const assignOptions = React.useMemo(() => users.map(u => ({ value: u.id, label: u.full_name })), [users]);
  const pmOptions = React.useMemo(() => users.filter(u => u.role === 'tlines_pm').map(u => ({ value: u.id, label: u.full_name })), [users]);
  const trustPmOptions = React.useMemo(() => users.filter(u => u.role === 'trustlines_pm').map(u => ({ value: u.id, label: u.full_name })), [users]);
  // Card tasks: T Lines Tasks go to T-Lines people, Trust Lines Tasks to Trust Lines people
  // (Team → company side, else the role's default side).
  const trustStaff = React.useMemo(() => users.filter(u => u.side !== 't_lines').map(u => ({ id: u.id, full_name: u.full_name })), [users]);
  const tlinesStaff = React.useMemo(() => users.filter(u => u.side === 't_lines').map(u => ({ id: u.id, full_name: u.full_name })), [users]);
  const assign = React.useCallback(async (item: BoardCardItem, role: AssignRole, userId: string | null) => {
    if (!item.assign) return;
    const key = assignKey(item, role);
    const saved = role === 'tlines_pm' ? item.assign.tlinesUserId ?? null : item.assign.userId;
    const before = key in assigned ? assigned[key] : saved;
    if (before === userId) return;
    setAssigned(a => ({ ...a, [key]: userId }));
    try {
      const res = await fetch('/api/tlines-dashboard/assignee', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemKind: item.assign.kind, itemId: item.id, stage: item.assign.stage, role, label: item.assign.label, userId }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Could not save');
    } catch (e) {
      setAssigned(a => ({ ...a, [key]: before }));
      toast.error(e instanceof Error ? e.message : 'Could not save the assignment');
    }
  }, [assigned]);
  const assignCtx = React.useMemo(() => ({ options: assignOptions, pmOptions, trustPmOptions, canAssign, assigned, assign }), [assignOptions, pmOptions, trustPmOptions, canAssign, assigned, assign]);
  // Drag a card onto another stage: saves the project's stage (as the pop-up's Stage picker does).
  const router = useRouter();
  // Card → Archive: the project leaves the board; every card of its number goes into the snapshot.
  const archiveCard = React.useCallback(async (item: BoardCardItem, reason: string) => {
    const key = archiveKey(item);
    const same = columns.flatMap(c => c.sections.flatMap(s => s.items)).filter(i => i !== item && archiveKey(i) === key);
    const res = await fetch('/api/tlines-dashboard/archive', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cards: [item, ...same], reason }),
    }).catch(() => null);
    const b = await res?.json().catch(() => null);
    if (!res?.ok) { toast.error(b?.error ?? 'Could not archive'); throw new Error('archive failed'); }
    toast.success(`${item.projectNo ? `#${item.projectNo} ` : ''}${item.title} archived`);
    setOpen(null);
    router.refresh();
  }, [columns, router]);
  const [dragging, setDragging] = React.useState<{ item: BoardCardItem; from: string } | null>(null);
  const move = React.useCallback(async (item: BoardCardItem, to: string, from?: string) => {
    setDragging(null);
    // A move that opens the project in the Trust System is asked first, every time.
    const openInTrust = item.kind !== 'trust' && !item.placement && opensInTrust(to, from);
    if (openInTrust && !window.confirm(trustOpenWarning(item.projectNo, BOARD_STAGE_LABEL[to as keyof typeof BOARD_STAGE_LABEL] ?? to))) return;
    const res = await fetch('/api/tlines-dashboard/stage', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectNo: item.projectNo, stage: to, from, openInTrust, ...(item.placement ? { placementId: item.placement.id } : {}) }),
    }).catch(() => null);
    const b = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) { toast.error(b?.error ?? 'Could not move the card'); return; }
    toast.success(`#${item.projectNo} moved to ${BOARD_STAGE_LABEL[to as keyof typeof BOARD_STAGE_LABEL] ?? to}`);
    const h = b?.handover as { opened?: boolean; existed?: boolean; error?: string; skipped?: string } | null;
    if (h?.opened) toast.success(`#${item.projectNo} opened in the Trust System — Trust Lines has it now`);
    else if (h?.error || h?.skipped) toast.warning(`Not opened in the Trust System: ${h.error ?? h.skipped}`);
    router.refresh();
  }, [router]);
  const saveInstall = React.useCallback(async (item: BoardCardItem, date: string | null): Promise<boolean> => {
    const res = await fetch('/api/tlines-dashboard/install-date', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectNo: item.projectNo, date, name: item.title, site: item.subtitle, region: item.regionCode }),
    }).catch(() => null);
    const b = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) { toast.error(b?.error ?? 'Could not save the installation date'); return false; }
    toast.success(date ? `#${item.projectNo} installation: ${date.slice(5, 7)}/${date.slice(8, 10)}/${date.slice(0, 4)}${b?.created ? ' — added to the installation plan' : ''}` : `#${item.projectNo} installation date cleared`);
    router.refresh();
    return true;
  }, [router]);
  const moveCtx = React.useMemo(() => ({ canMove: canSetStage, canSetInstall: canSetInstallDate, saveInstall: (i: BoardCardItem, d: string | null) => void saveInstall(i, d), dragging, setDragging, move: (i: BoardCardItem, to: string) => void move(i, to, dragging?.item === i ? dragging.from : undefined) }), [canSetStage, canSetInstallDate, saveInstall, dragging, move]);
  const handleOpen: OpenCard = (item, section, focus) => setOpen({ item, section, focus });
  // A partial shipment's twin card (the other part of the project), by its id.
  const openById = React.useCallback((id: string) => {
    for (const c of columns) for (const s of c.sections) {
      const item = s.items.find(i => i.id === id);
      if (item) { setOpen({ item, section: s }); return; }
    }
    toast.info('The other part isn’t on your board (another branch or another PM).');
  }, [columns]);
  // Data Alerts → "show me" (?alert=<id>&i=<n>): open the alert's cards one by one (AlertWalker).
  const searchParams = useSearchParams();
  const alertId = searchParams.get('alert');
  const alertStart = Math.max(0, Number(searchParams.get('i')) || 0);
  // A Notes mention's link (?note=<card key>): open that card on its Notes chat, once.
  const noteParam = searchParams.get('note');
  const noteDone = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!noteParam || noteDone.current === noteParam || !columns.length) return;
    noteDone.current = noteParam;
    const all = columns.flatMap(c => c.sections.flatMap(s => s.items.map(item => ({ item, section: s }))));
    const same = all.filter(c => archiveKey(c.item) === noteParam);
    const hit = same.find(c => c.item.kind !== 'opportunity') ?? same[0];
    if (hit) setOpen({ item: hit.item, section: hit.section, notes: true });
    else toast.info('That project isn’t on your board (another branch, or archived).');
  }, [noteParam, columns]);
  // The deal's own card, else the project's card (same number) — a project card shows every deal
  // of its number, so both deals of a duplicate open in the one project screen.
  const findCard = React.useCallback((id: string | null, no: string | null) => {
    const all = columns.flatMap(c => c.sections.flatMap(s => s.items.map(item => ({ item, section: s }))));
    const own = id ? all.find(c => c.item.id === id) : undefined;
    if (own) return own;
    if (!no) return null;
    const same = all.filter(c => (c.item.projectNo ?? projectNumber(c.item.badgeTop)) === no);
    return same.find(c => c.item.kind !== 'opportunity') ?? same[0] ?? null;
  }, [columns]);
  // The step filter offers the board's own steps, in board order.
  // Leads aren't a step here (the Clients / Leads picker shows them); Deal Closed sits where the
  // deal closes, after Clients Opportunity.
  const stageOptions = React.useMemo(() => [
    { value: '', label: 'All stages' },
    ...(columns[0]?.sections ?? []).filter(s => s.key !== 'leads').flatMap(s => s.key === 'opportunity'
      ? [{ value: s.key, label: s.label }, { value: DEAL_CLOSED, label: 'Deal Closed' }]
      : [{ value: s.key, label: s.label }]),
  ], [columns]);
  const dates = useDateRange(stageOptions);
  const isDashboard = layout === 'dashboard';

  return (
    <MoveContext.Provider value={moveCtx}>
    <TwinContext.Provider value={openById}>
    <AssignContext.Provider value={assignCtx}>
      <PageHead
        heading={heading ?? (isDashboard ? 'Dashboard' : undefined)} subheading={subheading} canCreateTask={canCreateTask}
        crumbs={isDashboard ? DASHBOARD_CRUMBS : BOARD_CRUMBS}
        newProjectHref={newProjectHref}
      />
      {top}
      {columns.length > 0 && <DeadlineStrip columns={columns} onOpen={handleOpen} />}
      {trustError && (
        <p role="status" className="m-0 rounded-[8px] px-3 py-2 text-[13px] font-medium" style={{ background: 'var(--status-t0-bg)', color: 'var(--status-t0-fg)' }}>
          Trust System couldn’t be read — Finalization to Shipped are empty: {trustError}
        </p>
      )}
      {columns.length === 0 ? (
        <>
        {kpis && <div className="mb-3">{kpis}</div>}
        <EmptyState
          boxed
          icon={<MapPinOff />}
          title="No branch is assigned to your account yet"
          description="Ask an admin to set your region on the Team page."
        />
        </>
      ) : (
        <HideTlinesContext.Provider value={hideTlines}><Board columns={columns} onOpen={handleOpen} accounts={accounts} byPm={byPm} lockedPms={lockedPms} dates={dates} datesInBar={!isDashboard} kpis={kpis} counts={isDashboard && countTiles} pageScroll={isDashboard} gantt={gantt} stageSpells={stageSpells} salesView={salesView} archive={canArchive} headActions={headActions} /></HideTlinesContext.Provider>
      )}
      {open && <BoardItemView key={open.item.id} item={open.item} section={open.section} focus={open.focus} dealFocus={open.dealFocus} assignees={assignees} canEdit={canEdit} companyEdit={companyEdit}
        staff={trustStaff} everyone={tlinesStaff} hideTlines={hideTlines} meId={meId} canEditTrustTasks={canEditTrustTasks} canSetStage={canSetStage} canSetYear={canSetYear} canEditTimeline={canEditTimeline}
        canPartialShip={canPartialShip} openNotes={!!open.notes} onOpenTwin={openById}
        onSetInstall={canSetInstallDate && open.item.projectNo ? date => saveInstall(open.item, date) : undefined}
        onArchive={canArchive ? reason => archiveCard(open.item, reason) : undefined} onClose={() => setOpen(null)} />}
      {alertId && /^[0-9a-f-]{36}$/i.test(alertId) && (
        <AlertWalker key={`${alertId}:${alertStart}`} alertId={alertId} startAt={alertStart} findCard={findCard}
          openCard={(c, deal) => setOpen({ item: c.item, section: c.section, dealFocus: deal })}
          openDealCard={(deal, label, sub, no) => setOpen({ item: offBoardItem(deal, label, sub, no), section: OFF_BOARD, dealFocus: deal })}
          closeCard={() => setOpen(null)} />
      )}
    </AssignContext.Provider>
    </TwinContext.Provider>
    </MoveContext.Provider>
  );
}
