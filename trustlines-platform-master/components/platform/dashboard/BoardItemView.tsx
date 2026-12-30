'use client';

import * as React from 'react';
import { StatusPill } from './StatusPill';
import type { CardFocus } from './BranchBoard';
import Link from 'next/link';
import { toast } from 'sonner';
import { CardYearField } from '@/components/platform/dashboard/CardYearField';
import {
  Archive, CircleCheck, CircleDashed, CircleDotDashed, CircleX, CloudSync, Cog, DraftingCompass, ExternalLink, Hammer,
  Handshake, Landmark, Loader, Loader2, PanelLeftClose, PanelLeftOpen, Pause, Ship, Target, Trash, X,
  type LucideIcon,
} from 'lucide-react';
import { Select as FilterSelect } from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmModal, ModalPanel } from '@/components/ui/modal';
import { ToneChip } from '@/components/ui/tone-chip';
import { OpportunityQuickView } from '@/components/platform/marketing/OpportunityQuickView';
import { ProspectQuickView } from '@/components/platform/marketing/ProspectQuickView';
import { StepStrip, type ContactStep } from '@/components/platform/marketing/prospect-detail/StepStrip';
import { BoardTaskPanel } from './BoardTaskPanel';
import { BoardNotesButton } from './BoardNotes';
import { archiveKey } from '@/lib/board/archive';
import { BoardTimelinePanel } from './BoardTimelinePanel';
import { PartialShipBar } from './PartialShip';
import { rowsForCard, sentEarlyIds } from '@/lib/board/partialShip';
import { projectNumber } from '@/lib/keyClients/match';
import {
  buildCardTabs, isShipped, type CardDeal, type CardDetails, type CardInstall, type CardItemDetail, type CardMoney,
  type CardProject, type CardProjectExtra, type CardTab, type ChipTone, type MoneyLevel,
} from '@/lib/dashboard/cardTabs';
import { typeLabel, FULL_SOLUTION, type TrustItem } from '@/lib/trust/board';
import { STAGE_LABELS } from '@/lib/workflow/machine';
import type { ProjectStage } from '@/types/database';
import type { BoardCardItem, BoardSection } from './BranchBoard';
import { useRouter } from 'next/navigation';
import { SERVICE_LINES, serviceLineLabel } from '@/lib/regions';
import { HEADING } from '@/components/platform/shared/panelStyles';
import { BOARD_STAGES, BOARD_STAGE_LABEL, isBoardStage } from '@/lib/board/stageOverride';
import { opensInTrust, trustOpenWarning } from '@/lib/board/handoverRule';
import { isoDateToDMY as fmtDate } from '@/lib/formatters';

// Design: Figma "TRUST-LINES ERP" → "Page content" (node 359:25337, new version 908:25017) — the
// popup a dashboard card opens. Under the heading: T Lines Tasks and Trust Lines Tasks. Left: one tab
// per stage the project has reached (lib/dashboard/cardTabs); middle: that stage's details.
// On top, the Contact pop-up's three steps: Before Closed = the Potential / Opportunity stages, After
// Closed = the project's (Finalization, PO + PF, Production…); Client Info opens the Contact itself.

// Status Chip icons by tone (Figma Status Language): idle, in progress, waiting, done, lost.
const TONE_ICON: Record<ChipTone, LucideIcon | 'in-review'> = { t0: CircleDashed, t2: CircleDotDashed, t7: 'in-review', t9: CircleCheck, t10: CircleX };

const notYet = () => toast.info('Not connected yet');

/** Board step → the After Closed tab a card in it opens on (steps past Clients Opportunity only). */
const AFTER_CLOSED_TAB: Record<string, string> = {
  finalization: 'finalization', technical: 'po_pf', to_production: 'production', in_production: 'production',
  shipped: 'shipping', partial_shipped: 'shipping', ready: 'shipping', installation: 'installation', completed: 'installation',
};

interface CardData { project: CardProject | null; deals: CardDeal[]; details: CardDetails | null; allowed: string[]; prospectId?: string | null }

export function BoardItemView({ item, section, assignees, canEdit, companyEdit = 'none', staff = [], everyone = [], hideTlines = false, meId = null, canEditTrustTasks = false, canSetStage = false, canSetYear = false, canEditTimeline = false, canPartialShip = false, openNotes = false, onOpenTwin, focus = null, dealFocus = null, onArchive, onSetInstall, onClose }: {
  /** Change the card's installation date (the deadline's proposal uses it). */
  onSetInstall?: (date: string) => Promise<boolean>;
  item: BoardCardItem;
  section: BoardSection;
  /** Set the card's company here: 'any' always, 'empty' only while it has none. */
  companyEdit?: 'any' | 'empty' | 'none';
  assignees: { id: string; full_name: string }[];
  canEdit: boolean;
  /** Who a Trust Lines task can be assigned to. */
  staff?: { id: string; full_name: string }[];
  /** Who a T Lines task can be assigned to. */
  everyone?: { id: string; full_name: string }[];
  /** Open the Notes chat right away (a notification's link, ?note=…). */
  openNotes?: boolean;
  /** The viewer (an assignee may tick their own task done). */
  meId?: string | null;
  /** Add / change the meeting tasks (the API checks it too). */
  canEditTrustTasks?: boolean;
  /** Trust Lines side viewer: no T Lines Tasks panel (the API refuses it too). */
  hideTlines?: boolean;
  /** Stage → move the project to another board stage by hand (the API checks it too). */
  canSetStage?: boolean;
  /** Opened from a status chip: show the table with these rows, highlighted. */
  focus?: CardFocus | null;
  /** Opened from a data alert: show this deal's tab (Before Closed). Changing it switches the tab. */
  dealFocus?: { id: string; kind: 'opportunity' | 'potential' } | null;
  /** Archive the project (board_archive): only for people with the archive switch; absent = no button. */
  onArchive?: (reason: string) => Promise<void>;
  /** Priority / step times on the Deadlines panel (Roles page → "Set project deadlines"). */
  canEditTimeline?: boolean;
  /** May type in the card's year (board_card_years, 198) when the Trust System doesn't give one. */
  canSetYear?: boolean;
  /** 'all' projects, or only 'own' ones (where this person is the card's T-Lines PM). */
  canPartialShip?: 'all' | 'own' | false;
  /** Opens the other part of a partially shipped project. */
  onOpenTwin?: (id: string) => void;
  onClose: () => void;
}) {
  const [data, setData] = React.useState<CardData | null>(null);
  const archiveReason = React.useRef('');
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [openDeal, setOpenDeal] = React.useState<CardDeal | null>(null);
  const [step, setStep] = React.useState<ContactStep | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const kind = item.kind === 'opportunity' ? (item.assign?.kind === 'potential' ? 'potential' : 'opportunity') : item.kind;
    const qs = new URLSearchParams({ kind, id: item.id, ...(item.projectNo ? { no: item.projectNo } : {}) });
    fetch(`/api/tlines-dashboard/card?${qs}`)
      .then(async r => { const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error ?? 'Could not load this project'); return b as CardData; })
      .then(b => { if (!cancelled) setData(b); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load this project'); });
    return () => { cancelled = true; };
  }, [item]);

  const today = React.useMemo(() => new Date().toISOString().slice(0, 10), []);
  const focusDone = React.useRef(false);
  // Opened from a status chip: those rows' full details in a second pop-up on top.
  // and any row of the tables opens its own details the same way (onlyId).
  const [rowDetail, setRowDetail] = React.useState<{ focus: CardFocus; onlyId?: string } | null>(null);
  const openRow = React.useCallback((r: CardItemDetail) => setRowDetail({ focus: { type: typeLabel(r.type) ?? r.type, status: r.status ?? '' }, onlyId: r.id }), []);
  // A partly shipped project: the shipped part's card shows only its rows, the rest's card the rest.
  const details = React.useMemo(
    () => (data?.details ? { ...data.details, items: rowsForCard(data.details.items, item.partial, item.trustItems) } : null),
    [data, item.partial, item.trustItems],
  );
  // The rest's card of a partly shipped project: the rows that already left, shown apart.
  const sentIds = React.useMemo(() => (details && item.partial?.role === 'rest' ? sentEarlyIds(details.items, item.trustItems) : new Set<string>()), [details, item.partial, item.trustItems]);
  // What the card is still waiting for: the rows that left are done, so they count for nothing late.
  const openItems = React.useMemo(() => item.trustItems?.filter(i => !i.sentEarly) ?? null, [item.trustItems]);
  // Stage menu (Figma 1228:10121): an icon rail by default; the toggle opens it to full rows. Remembered per browser.
  const [railOpen, setRailOpen] = React.useState(false);
  React.useEffect(() => {
    try { if (localStorage.getItem(RAIL_KEY) === 'open') setRailOpen(true); } catch { /* storage blocked */ }
  }, []);
  const toggleRail = () => setRailOpen(o => {
    try { localStorage.setItem(RAIL_KEY, o ? 'closed' : 'open'); } catch { /* storage blocked */ }
    return !o;
  });
  const tabs = React.useMemo(
    () => (data ? buildCardTabs({ deals: data.deals, project: data.project, trustItems: openItems, details, today, allowed: data.allowed }) : []),
    [data, details, openItems, today],
  );
  // A card past Clients Opportunity opens on After Closed, on the tab of the step it is in (else
  // the furthest project tab). Otherwise on the Opportunity: the card's own deal, else the latest
  // Opportunity (then Potential), else the furthest stage reached.
  const projectTabs = tabs.filter(t => t.phase === 'project');
  const stageTab = AFTER_CLOSED_TAB[section.key];
  const afterClosed = stageTab !== undefined && projectTabs.length > 0
    ? projectTabs.find(t => t.key === stageTab) ?? projectTabs.at(-1)!
    : null;
  const opening = afterClosed
    ?? tabs.find(t => t.view === 'deal' && t.deal.id === item.id)
    ?? tabs.filter(t => t.phase === 'opportunity').at(-1)
    ?? tabs.filter(t => t.phase === 'potential').at(-1)
    ?? tabs.at(-1) ?? null;
  // On a project stage (often set by hand from PROJECTS PROGRESS) with no project rows anywhere yet.
  const noProjectData = !!data && stageTab !== undefined && projectTabs.length === 0;
  // Before Closed until the project has started, then After Closed — unless a step was picked.
  const shownStep: ContactStep = step ?? (opening?.phase === 'project' ? 'after' : 'before');
  const stepTabs = tabs.filter(t => (shownStep === 'after' ? t.phase === 'project' : t.phase !== 'project'));
  const active = stepTabs.find(t => t.key === selected)
    ?? (opening && stepTabs.includes(opening) ? opening : null)
    ?? (shownStep === 'after' ? stepTabs[0] : stepTabs.at(-1)) ?? null;

  // The card's company (Store Maker / Premium / Design Build).
  const [company, setCompany] = React.useState<string | null>(item.company ?? null);
  const [savingCompany, setSavingCompany] = React.useState(false);
  const canSetCompany = companyEdit === 'any' || (companyEdit === 'empty' && !company);
  // The project number on top: the card's badge, or "#507" when the badge carries no number ("OP").
  const cardBadge = [item.badgeTop, item.badgeBottom].filter(Boolean).join(' ');
  const headBadge = item.projectNo && !/d/.test(cardBadge) ? `#${item.projectNo}` : cardBadge;
  const router = useRouter();
  // The board stage: the board's own unless a PM set one (board_stage_overrides, 166).
  const stageNo = item.projectNo ?? projectNumber(item.badgeTop);
  const autoStageKey = item.override ? item.autoStage : section.key;
  const autoStageLabel = autoStageKey === 'none' ? 'not on the board' : autoStageKey && isBoardStage(autoStageKey) ? BOARD_STAGE_LABEL[autoStageKey] : section.label;
  const [savingStage, setSavingStage] = React.useState(false);
  async function saveStage(value: string) {
    if (!stageNo || (item.placement ? value === 'auto' || value === section.key : value === 'auto' ? !item.override : value === item.override?.stage)) return;
    // A move that opens the project in the Trust System is asked first, every time.
    const openInTrust = value !== 'auto' && item.kind !== 'trust' && !item.placement && opensInTrust(value, section.key);
    if (openInTrust && !window.confirm(trustOpenWarning(stageNo, BOARD_STAGE_LABEL[value as keyof typeof BOARD_STAGE_LABEL] ?? value))) return;
    setSavingStage(true);
    try {
      const res = await fetch('/api/tlines-dashboard/stage', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectNo: stageNo, stage: value === 'auto' ? null : value, from: section.key, openInTrust, ...(item.placement ? { placementId: item.placement.id } : {}) }),
      });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error ?? 'Could not save the stage');
      if (b?.handover?.opened) toast.success(`#${stageNo} opened in the Trust System — Trust Lines has it now`);
      else if (b?.handover?.error || b?.handover?.skipped) toast.warning(`Not opened in the Trust System: ${b.handover.error ?? b.handover.skipped}`);
      toast.success(value === 'auto' ? `#${stageNo} back to the automatic stage (${autoStageLabel})` : `#${stageNo} moved to ${BOARD_STAGE_LABEL[value as keyof typeof BOARD_STAGE_LABEL]}`);
      router.refresh();
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save the stage'); }
    finally { setSavingStage(false); }
  }
  async function saveCompany(value: string) {
    if (!value || value === company) return;
    setSavingCompany(true);
    try {
      const kind = item.kind === 'opportunity' ? (item.assign?.kind === 'potential' ? 'potential' : 'opportunity') : item.kind;
      const res = await fetch('/api/tlines-dashboard/company', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, id: item.id, no: item.projectNo ?? null, serviceLine: value }),
      });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error ?? 'Could not save the company');
      setCompany(value);
      toast.success(`Company set: ${serviceLineLabel(value)}`);
      router.refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save the company'); }
    finally { setSavingCompany(false); }
  }
  // The meeting task lists (T Lines / Trust Lines, migrations 153-154) hang on the project number,
  // so every card of the project shares them; a card without one keeps its own lists.
  const cardNo = item.projectNo ?? projectNumber(item.badgeTop);
  const boardTasksApi = `/api/tlines-dashboard/trust-tasks/${cardNo ? `no-${cardNo}` : `${item.kind}-${item.id}`}`;

  // Opened from a status chip: the After Closed step, on the Production table (else PO + PF / Shipping).
  React.useEffect(() => {
    if (!focus || focusDone.current || !tabs.length) return;
    focusDone.current = true;
    const t = ['production', 'po_pf', 'shipping'].map(k => tabs.find(x => x.key === k)).find(Boolean);
    if (t) { setStep('after'); setSelected(t.key); }
    setRowDetail({ focus });
  }, [focus, tabs]);

  // Opened from a data alert: that deal's tab, on its step.
  const dealKey = dealFocus ? `${dealFocus.kind}:${dealFocus.id}` : null;
  React.useEffect(() => {
    if (!dealKey) return;
    const t = tabs.find(x => x.key === dealKey);
    if (t) { setStep(t.phase === 'project' ? 'after' : 'before'); setSelected(t.key); }
  }, [dealKey, tabs]);

  // Who can be @-mentioned in Notes: the T-Lines and Trust Lines staff lists, once each.
  const notePeople = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of [...everyone, ...staff]) if (p.id && p.full_name && !seen.has(p.id)) seen.set(p.id, p.full_name);
    return [...seen].map(([id, name]) => ({ id, name }));
  }, [everyone, staff]);

  // The card's own stage tone: its tint, with the accent darkened for the text.
  const stageInk = `color-mix(in srgb, ${section.accent} 60%, black)`;

  return (
    // While a deal is open on top, Escape / clicks belong to that deal, not this panel.
    <ModalPanel
      onOpenChange={o => { if (!o && !openDeal && !rowDetail) onClose(); }}
      aria-label={item.title}
      layerClassName="z-[10000]"
      containerClassName="px-4 py-[3vh]"
    >
      <div
        className="relative flex h-[94vh] w-[96vw] max-w-[1616px] flex-col gap-6 overflow-hidden rounded-[11px] bg-ui-page-bg p-8 shadow-04"
      >
        {/* Close: fixed in the top-right corner like the step strip — it stays in view while the body scrolls.
            Client Info has its own (the Contact's header). */}
        {!(shownStep === 'client' && data?.prospectId) && (
          <button type="button" aria-label="Close" onClick={onClose}
            className={`absolute right-6 top-6 z-10 flex size-10 items-center justify-center rounded-[6px] bg-ui-page-bg hover:bg-ui-hover-bg ${HEADING}`}>
            <X size={32} strokeWidth={1.5} aria-hidden />
          </button>
        )}
        <StepStrip
          flush step={shownStep} disabled={data?.prospectId ? [] : ['client']}
          onStep={s => { setStep(s); setSelected(null); }}
        />
        {/* Client Info: the card's Contact, in this same pop-up (its own header, tabs and Activity). */}
        {shownStep === 'client' && data?.prospectId ? (
          <div className="flex min-h-0 flex-1 flex-col gap-4">
            {/* Which project this is — the Contact below is the company / person behind it. */}
            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-[8px] border border-ui-divider bg-ui-surface px-4 py-2.5">
              {headBadge && (
                <span className="flex h-7 shrink-0 items-center rounded-[6px] px-2 text-[15px] font-semibold leading-none" style={{ background: section.bg, color: stageInk }}>{headBadge}</span>
              )}
              <span className={`min-w-0 truncate text-[16px] font-semibold ${HEADING}`}>{item.title}</span>
              {item.category && <span className="text-[13px] text-ui-body">{item.category}</span>}
              <span className="inline-flex h-[22px] items-center gap-2 rounded-[4px] px-2.5 text-[12px] font-medium leading-4" style={{ background: section.bg, color: stageInk }}>
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: stageInk }} aria-hidden />
                {section.label}
              </span>
              {item.subtitle && <span className="min-w-0 truncate text-[13px] text-ui-text-secondary">{item.subtitle}</span>}
            </div>
            <div className="min-h-0 flex-1">
            <ProspectQuickView embedded prospectId={data.prospectId} canEdit={canEdit} onClose={onClose} />
            </div>
          </div>
        ) : (
        // Everything under the step strip scrolls as one when the screen is short (iPad, small
        // laptops); the stage list / details below keep a usable height instead of being squeezed.
        <div className="scroll-visible -mr-4 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain pr-4">
        {/* ── Page heading ─────────────────────────────────────────── */}
        <div className="flex shrink-0 items-end justify-between gap-6">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 flex-col">
              <div className="flex min-w-0 items-center gap-4">
                {headBadge && (
                  <span className="flex h-9 shrink-0 items-center rounded-[6px] px-2.5 text-[20px] font-semibold leading-none" style={{ background: section.bg, color: stageInk }}>
                    {headBadge}
                  </span>
                )}
                <h2 className={`m-0 truncate text-[28px] font-semibold leading-[1.35] ${HEADING}`}>{item.title}</h2>
                {item.onHold && <span title={item.holdReason ?? undefined}><Chip tone="t0" icon={Pause}>On Hold</Chip></span>}
              </div>
              {item.category && <p className={`m-0 text-[14px] font-medium leading-[1.35] ${HEADING}`}>{item.category}</p>}
            </div>
            <span className="inline-flex h-[22px] w-fit items-center gap-2 rounded-[4px] px-2.5 text-[12px] font-medium leading-4" style={{ background: section.bg, color: stageInk }}>
              <span className="size-1.5 shrink-0 rounded-full" style={{ background: stageInk }} aria-hidden />
              {section.label}
            </span>
            {item.subtitle && <p className="m-0 truncate text-[14px] leading-[1.35] text-ui-text-secondary">{item.subtitle}</p>}
            {/* Stage: where the board shows this project. Automatic = worked out from the Trust System /
                the deal / the installation plan; a PM can put it elsewhere (every card of the number moves). */}
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-ui-body">
              <span className="font-medium text-ui-text-secondary">Stage:</span>
              {canSetStage && stageNo ? (
                <FilterSelect
                  aria-label="Board stage"
                  options={[...(item.placement ? [] : [{ value: 'auto', label: `Automatic — ${autoStageLabel}` }]), ...BOARD_STAGES.map(s => ({ value: s, label: BOARD_STAGE_LABEL[s] }))]}
                  value={item.placement ? section.key : item.override?.stage ?? 'auto'}
                  disabled={savingStage}
                  onValueChange={v => void saveStage(v ?? 'auto')}
                  className="h-8 w-[260px] text-[13px]"
                />
              ) : (
                <span className="font-semibold">{section.label}</span>
              )}
              {item.override ? (
                <span className="rounded-[4px] px-2 py-0.5 text-[12px] font-medium" style={{ background: 'var(--status-t7-bg)', color: 'var(--status-t7-fg)' }}>
                  Set by {item.override.setByName ?? 'a PM'} · {fmtDate(item.override.setAt.slice(0, 10))} · {autoStageKey === 'none' ? 'without it the card would not be on the board' : <>automatic would be {autoStageLabel}</>}
                </span>
              ) : item.source ? (
                <span className="text-[12px] text-ui-text-secondary">from {item.source}</span>
              ) : null}
            </div>
            <CardYearField item={item} canEdit={canSetYear} />
            {/* On Hold is not a board stage: it comes from the card's source (the Sales deal's own Stage,
                the Trust System types, the installation plan), so it is changed there, not here. */}
            {item.onHold && (
              <p className="m-0 flex items-start gap-1.5 text-[12px] leading-[1.4]" style={{ color: 'var(--board-hold-fg)' }}>
                <Pause size={12} aria-hidden className="mt-0.5 shrink-0" />
                <span><b>On Hold</b> isn’t a board stage. {item.holdReason ?? 'It comes from where this card’s data comes from.'}</span>
              </p>
            )}
            <PartialShipBar item={item} section={section}
              canEdit={canPartialShip === 'all' || (canPartialShip === 'own' && !!meId && (item.assign?.tlinesUserId ?? item.tlinesPmId ?? null) === meId)} onOpenTwin={onOpenTwin} onDone={onClose} />
            <div className="flex items-center gap-2 text-[13px] text-ui-body">
              <span className="font-medium text-ui-text-secondary">Company:</span>
              {canSetCompany ? (
                <FilterSelect
                  aria-label="Company"
                  options={[...(company ? [] : [{ value: '', label: 'Choose the company…' }]), ...SERVICE_LINES.map(s => ({ value: s.value, label: s.label }))]}
                  value={company ?? ''}
                  disabled={savingCompany}
                  onValueChange={v => void saveCompany(v ?? '')}
                  className={`h-8 w-[200px] text-[13px] ${company ? '' : 'border-[var(--status-t0-fg)]'}`}
                />
              ) : (
                <span className="font-semibold">{company ? serviceLineLabel(company) : 'Not set'}</span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end justify-between gap-6 self-stretch">
            {/* The close button sits fixed in the panel's top-right corner (below); this keeps its room. */}
            <span className="size-10" aria-hidden />
            <div className="flex flex-wrap items-center justify-end gap-4">
              <div className="flex items-center gap-2">
                {/* Open notes on the project (board_notes, 182) — every card of the number shares them. */}
                <BoardNotesButton noteKey={archiveKey(item)} title={`${item.projectNo ? `#${item.projectNo} ` : ''}${item.title}`}
                  region={item.regionCode ?? null} people={notePeople} startOpen={openNotes}
                  projectPeople={[item.assign?.userId, item.assign?.tlinesUserId, item.tlinesPmId].filter((x): x is string => !!x)} />
                <button type="button" onClick={notYet} className="flex h-10 items-center gap-2 rounded-[6px] border border-solid pl-5 pr-6 text-[13px] font-medium hover:brightness-95" style={{ background: 'var(--status-t10-bg)', borderColor: 'var(--status-t10-fg)', color: 'var(--status-t10-fg)' }}>
                  <Trash size={16} aria-hidden /> Delete
                </button>
                <button type="button" onClick={notYet} className={`flex h-10 items-center gap-2 rounded-[6px] border border-solid border-current pl-5 pr-6 text-[13px] font-medium hover:bg-ui-hover-bg ${HEADING}`}>
                  <CloudSync size={16} aria-hidden /> Back up
                </button>
                {onArchive && (
                  <ConfirmModal
                    layerClassName="z-[10002]"
                    trigger={(
                      <button type="button" className="flex h-10 items-center gap-2 rounded-[6px] bg-[var(--color-secondary-700)] pl-5 pr-6 text-[13px] font-medium text-white hover:brightness-110">
                        <Archive size={16} aria-hidden /> Archive
                      </button>
                    )}
                    title="Archive this project?"
                    confirmLabel="Archive"
                    description={`${item.projectNo ? `#${item.projectNo} ` : ''}${item.title} leaves the board — every card of ${item.projectNo ? 'this project number' : 'this card'}. Its stage, PMs, tasks, installation plan rows, our projects and Sales deals are kept in the Archive. Nothing is deleted; Restore puts it back.`}
                    onConfirm={() => onArchive(archiveReason.current)}
                  >
                    <label className="flex flex-col gap-1 text-[13px] font-medium text-ui-body">
                      Reason (optional)
                      <textarea rows={3} maxLength={500} onChange={e => { archiveReason.current = e.target.value; }}
                        placeholder="e.g. The client stopped the project"
                        className="rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-2.5 py-2 text-[13px] font-normal text-ui-body" />
                    </label>
                  </ConfirmModal>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── Tasks (Figma 908:25017): the project's meeting to-dos, T Lines' and Trust Lines' ─── */}
        <div className="flex shrink-0 flex-col gap-2.5 xl:flex-row xl:items-start">
          {!hideTlines && <BoardTaskPanel title="T Lines Tasks" apiBasePath={boardTasksApi} query="?side=tlines"
            assignees={everyone} canEdit={canEditTrustTasks} meId={meId} />}
          <BoardTaskPanel title="Trust Lines Tasks" apiBasePath={boardTasksApi} query="?side=trust"
            assignees={staff} canEdit={canEditTrustTasks} meId={meId} />
        </div>

        {/* ── Deadlines: the project's step plan and its warning (board_timelines, 176) ─── */}
        {item.timeline && <div className="shrink-0"><BoardTimelinePanel item={item} canEdit={canEditTimeline} onSetInstall={onSetInstall} /></div>}

        {/* ── Body: stage tabs on the left, the selected stage's details ─── */}
        <div className="flex min-h-[min(560px,75vh)] flex-1 gap-4">
          {(() => {
            // Icons only unless opened — or when there is no tab and only a message to show.
            const narrow = !railOpen && !!data && stepTabs.length > 0;
            return (
          <div role="tablist" aria-orientation="vertical" className={`flex shrink-0 flex-col gap-2 overflow-y-auto rounded-[10px] bg-ui-surface p-2 transition-[width] ${narrow ? 'w-[59px]' : 'w-[262px]'}`}>
            {data && stepTabs.length > 0 && (
              <button type="button" onClick={toggleRail} aria-expanded={!narrow}
                aria-label={narrow ? 'Show the stage names' : 'Show icons only'} title={narrow ? 'Show the stage names' : 'Show icons only'}
                className={`flex h-8 shrink-0 cursor-pointer items-center rounded-[6px] border-0 bg-transparent text-ui-text-secondary hover:bg-ui-hover-bg hover:text-ui-body focus-visible:outline-2 focus-visible:outline-ui-focus-ring ${narrow ? 'justify-center' : 'justify-end px-2'}`}>
                {narrow ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}
              </button>
            )}
            {!data && !error && <p className="m-0 flex items-center gap-2 p-3 text-[13px] text-ui-text-secondary"><Loader2 size={14} className="animate-spin" aria-hidden /> Loading…</p>}
            {data && stepTabs.length === 0 && (
              <p className="m-0 p-3 text-[13px] text-ui-text-secondary">
                {shownStep === 'after' && noProjectData ? 'No project rows yet — see the note on the right.' : tabs.length === 0 ? 'Nothing recorded for this project yet.' : shownStep === 'after' ? 'Not closed yet — the project stages show up here once it is won.' : 'No Potential or Opportunity on this project.'}
              </p>
            )}
            {stepTabs.map(t => {
              const on = t.key === active?.key;
              if (narrow) {
                const Icon = tabIcon(t);
                const tone = t.chip.tone;
                return (
                  <button
                    key={t.key} type="button" role="tab" aria-selected={on} onClick={() => setSelected(t.key)}
                    aria-label={`${t.title}${t.sub ? ` · ${t.sub}` : ''} — ${t.chip.label}`} title={`${t.title}${t.sub ? ` · ${t.sub}` : ''} — ${t.chip.label}`}
                    className={`flex h-[90px] w-full shrink-0 cursor-pointer items-center justify-center rounded-[6px] border-2 border-solid hover:brightness-95 focus-visible:outline-2 focus-visible:outline-ui-focus-ring ${on ? '' : 'border-transparent'}`}
                    style={{ background: `var(--status-${tone}-bg)`, color: `var(--status-${tone}-fg)`, ...(on ? { borderColor: `var(--status-${tone}-fg)` } : {}) }}
                  >
                    <Icon size={30} strokeWidth={1.5} aria-hidden />
                  </button>
                );
              }
              return (
                <button
                  key={t.key} type="button" role="tab" aria-selected={on} onClick={() => setSelected(t.key)}
                  className={`flex w-full flex-col gap-2 rounded-[6px] border border-solid px-5 py-3 text-left ${on ? 'border-ui-input-border bg-ui-page-bg shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'border-transparent bg-ui-page-bg hover:border-ui-divider'}`}
                >
                  <span className="flex w-full flex-col gap-[3px] leading-[1.4]">
                    <span className="text-[13px] font-semibold text-ui-body">{t.title}</span>
                    {t.sub && <span className="truncate text-[11px] text-ui-text-secondary">{t.sub}</span>}
                  </span>
                  <Chip tone={t.chip.tone}>{t.chip.label}</Chip>
                </button>
              );
            })}
          </div>
            );
          })()}
          <div role="tabpanel" className="min-w-0 flex-1 overflow-y-auto rounded-[8px] border border-solid border-ui-divider bg-ui-surface p-6">
            {error ? <p className="m-0 text-[13px] font-medium" style={{ color: 'var(--status-t10-fg)' }}>{error}</p>
              : active ? <Detail tab={active} project={data?.project ?? null} details={details} today={today} onOpenDeal={setOpenDeal} focus={focus} onOpenRow={openRow} sentIds={sentIds} />
              : data && shownStep === 'after' && noProjectData
                ? <EmptyState size="sm" icon={<CircleDashed />} title={`No project data for ${headBadge} yet`}
                    description={`The card is on ${section.label}${item.override ? ` because it was set by hand${item.override.note ? ` (${item.override.note})` : ''}` : ''}, but the Trust System and the ERP have no PO, PF, production, shipping or installation rows for this project yet. They show up here by themselves once the project is opened in the Trust System.`} />
              : data && <EmptyState size="sm" icon={<CircleDashed />} title="No stages yet" description="Its Potential, Opportunity and project stages show up here as it moves along." />}
          </div>
        </div>
        </div>
        )}
      </div>
      {rowDetail && details && (
        <RowDetailModal focus={rowDetail.focus} onlyId={rowDetail.onlyId} rows={details.items} money={details.money} onClose={() => setRowDetail(null)} />
      )}
      {openDeal && (
        <OpportunityQuickView opportunityId={openDeal.id} kind={openDeal.kind} assignees={assignees} canEdit={canEdit} onClose={() => setOpenDeal(null)} />
      )}
    </ModalPanel>
  );
}

const RAIL_KEY = 'boardItem.stageRail.v1';
/** The stage menu's icon for a tab (Figma 1228:10121). */
const TAB_ICON: Record<string, LucideIcon> = {
  finalization: DraftingCompass, po_pf: Cog, production: Loader, shipping: Ship, installation: Hammer, finance: Landmark,
};
function tabIcon(t: CardTab): LucideIcon {
  if (t.view === 'deal') return t.phase === 'potential' ? Target : Handshake;
  return TAB_ICON[t.key] ?? CircleDashed;
}

/** Figma Status Chip: tone + icon + label (colour is never the only signal). */
function Chip({ tone, icon, children }: { tone: ChipTone; icon?: LucideIcon; children: React.ReactNode }) {
  const Icon = icon ?? TONE_ICON[tone];
  return (
    <ToneChip
      tone={tone}
      className="h-[22px] w-fit"
      icon={Icon === 'in-review'
        // Figma's own icon for this tone (Status Chip, In review), tinted with the tone's text colour.
        ? <span aria-hidden className="size-3.5 shrink-0 bg-current" style={{ mask: 'url(/icons/status-in-review.svg) center / contain no-repeat', WebkitMask: 'url(/icons/status-in-review.svg) center / contain no-repeat' }} />
        : Icon}
    >
      {children}
    </ToneChip>
  );
}

function Detail({ tab, project, details, today, onOpenDeal, focus = null, onOpenRow, sentIds }: {
  tab: CardTab; project: CardProject | null; details: CardDetails | null; today: string; onOpenDeal: (d: CardDeal) => void; focus?: CardFocus | null;
  onOpenRow?: (r: CardItemDetail) => void;
  /** Rows that already left with a partial shipment (the rest's card). */
  sentIds?: Set<string>;
}) {
  if (tab.view === 'deal') {
    const d = tab.deal;
    return (
      <Panel title={tab.title} action={<ActionButton onClick={() => onOpenDeal(d)}>Open {tab.title.toLowerCase()} <ExternalLink size={14} aria-hidden /></ActionButton>}>
        <Fields rows={[
          ['Name', d.title], ['Brand', d.brand], ['Project code', d.code], ['Stage', d.stageLabel ?? typeLabel(d.stage)],
          ['Owner', d.owner], ['Created', fmtDate(d.createdAt)], ['Next step', d.nextAction], ['Next step date', fmtDate(d.nextActionDate)],
          ['Due', fmtDate(d.dueDate)],
        ]} />
      </Panel>
    );
  }
  if (tab.view === 'finalization') return <ProjectDetail project={project} extra={details?.extra ?? null} money={details?.money ?? 'none'} />;
  if (tab.view === 'installation') return <InstallDetail installs={tab.installs} />;
  if (tab.view === 'items') {
    return details?.items.length
      ? <RowsTable tab={tab} rows={details.items} money={details.money} today={today} focus={focus} onOpenRow={onOpenRow} sent={sentIds} />
      : <ItemsTable tab={tab} today={today} />;
  }
  return <FinanceDetail finance={tab.finance} />;
}

/** Finalization: everything we hold on the project — overview, dates, people, commercial terms. */
function ProjectDetail({ project, extra, money }: { project: CardProject | null; extra: CardProjectExtra | null; money: MoneyLevel }) {
  if (!project) {
    return (
      <Panel title="Finalization">
        <p className="m-0 text-[13px] text-ui-text-secondary">In the Trust System — not opened as a project here yet.</p>
      </Panel>
    );
  }
  const commercial: [string, string | null][] = [];
  if (extra && (money === 'all' || money === 'po')) {
    commercial.push(['Deal value', extra.dealValue ? money_(extra.dealValue, extra.currency ?? 'USD') : null], ['Payment terms', extra.paymentTerms ?? null]);
  }
  if (extra && money === 'all') commercial.push(['Margin target', extra.marginTarget != null ? `${extra.marginTarget}%` : null]);
  return (
    <Panel title="Finalization" action={<ActionLink href={`/projects/${project.id}`}>Open project <ExternalLink size={14} aria-hidden /></ActionLink>}>
      <Section title="Project">
        <Fields rows={[
          ['Project', `${project.code} — ${project.name}`], ['Stage', STAGE_LABELS[project.currentStage as ProjectStage] ?? project.currentStage],
          ['Client', extra?.client], ['Company', extra?.company ? serviceLineLabel(extra.company) : null],
          ['Region', extra?.region], ['Site', project.site],
          ['Scope', extra?.categories.length ? extra.categories.map(c => typeLabel(c) ?? c).join(', ') : null], ['Opened', fmtDate(extra?.createdAt)],
        ]} />
        {extra?.scope && <p className="m-0 whitespace-pre-line rounded-[8px] bg-ui-page-bg px-5 py-3 text-[13px] text-ui-body">{extra.scope}</p>}
      </Section>
      <Section title="Dates">
        <Fields rows={[
          ['Closed deal', fmtDate(project.closedDealDate)], ['Est. finalization', fmtDate(extra?.estFinalization)],
          ['Est. production start', fmtDate(extra?.estProductionStart)],
          ['Est. delivery', [fmtDate(project.estDeliveryDate), extra?.hardDeadline ? '(hard deadline)' : null].filter(Boolean).join(' ') || null],
          ['Actual delivery', fmtDate(extra?.actualDelivery)],
        ]} />
      </Section>
      {extra && (
        <Section title="People">
          <Fields rows={extra.people.map(p => [p.label, p.name] as [string, string | null])} />
        </Section>
      )}
      {commercial.length > 0 && (
        <Section title="Commercial">
          <Fields rows={commercial} />
        </Section>
      )}
    </Panel>
  );
}

/** PO + PF / Production / Shipping from our production rows, money cut to the viewer's level. */
/** The rows a status chip points at (type + status), as in the Trust System / Excel. */
// A "Full Solution" chip stands for every type: match on the status alone.
const matchesFocus = (focus: CardFocus, r: CardItemDetail) => (focus.type === FULL_SOLUTION || (typeLabel(r.type) ?? r.type).toLowerCase() === focus.type.toLowerCase())
  && (r.status ?? '').toUpperCase().replace(/ /g, '_') === focus.status.toUpperCase().replace(/ /g, '_');

/** Second pop-up over the card: every detail of those rows, money cut to the viewer's level. */
function RowDetailModal({ focus, onlyId, rows, money: level, onClose }: { focus: CardFocus; onlyId?: string; rows: CardItemDetail[]; money: MoneyLevel; onClose: () => void }) {
  const hit = onlyId ? rows.filter(r => r.id === onlyId) : rows.filter(r => matchesFocus(focus, r));
  const fields = (r: CardItemDetail): [string, React.ReactNode][] => ([
    ['Order type', typeLabel(r.orderType)],
    ['Status', <StatusPill key="s" status={r.status} />],
    ['Note', r.note], ['Description', r.description],
    ['Vendor', r.vendor], ['PF code', r.pfCode], ['PF signed', typeLabel(r.pfSign ?? null)], ['PO signed', typeLabel(r.poSign)],
    ['Price notes', r.priceNotes],
    ['STD', fmtDate(r.dates.std)], ['ETD', fmtDate(r.dates.etd)], ['RTD', fmtDate(r.dates.rtd)], ['RTR', fmtDate(r.dates.rtr)],
    ['RDY', fmtDate(r.dates.rdy)], ['FTD', fmtDate(r.dates.ftd)], ['SND', fmtDate(r.dates.snd)],
    ['Container', r.container?.no ? [r.container.no, fmtDate(r.container.departure)].filter(Boolean).join(' · ') : null],
    ['PF $', r.pfUsd ? money(r.pfUsd, 'USD') : null], ['PF TL', r.pfTl ? money(r.pfTl, 'TL') : null],
    ['PO / USD (type)', r.poGroupUsd ? money(r.poGroupUsd, 'USD') : null], ['Multiplier', r.multiplier ? `${r.multiplier}X` : null], ['Margin $ (type)', r.typeMarginUsd != null ? money(r.typeMarginUsd, 'USD') : null],
    ['Invoice', [r.poUsd ? money(r.poUsd, 'USD') : null, r.invoiceNo, fmtDate(r.invoiceDate ?? null)].filter(Boolean).join(' · ') || null],
    ['Paid $', r.paidUsd ? money(r.paidUsd, 'USD') : null], ['Paid TL', r.paidTl ? money(r.paidTl, 'TL') : null],
    ['Remaining $', r.remainingUsd ? money(r.remainingUsd, 'USD') : null], ['Remaining TL', r.remainingTl ? money(r.remainingTl, 'TL') : null],
    ['Payment rule', r.paymentRule],
  ] as [string, React.ReactNode][]).filter(([, v]) => v !== null && v !== undefined && v !== '');
  return (
    <ModalPanel onOpenChange={o => { if (!o) onClose(); }} aria-label={`${focus.type} · ${focus.status}`} layerClassName="z-[10001]" containerClassName="px-4 py-[6vh]">
      <div onClick={e => e.stopPropagation()} className="flex max-h-[85vh] w-[min(920px,94vw)] flex-col gap-4 overflow-hidden rounded-[11px] bg-ui-page-bg p-6 shadow-04">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h3 className={`m-0 flex items-center gap-2 text-[20px] font-semibold ${HEADING}`}>{focus.type} <StatusPill status={focus.status} /></h3>
            <p className="m-0 text-[12px] text-ui-text-secondary">{hit.length} row{hit.length === 1 ? '' : 's'} · live from the Trust System{level === 'po' ? ' · prices: PO only' : level === 'pf' ? ' · prices: PF only' : ''}</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className={`-m-1 flex size-9 items-center justify-center rounded-[6px] hover:bg-ui-hover-bg ${HEADING}`}><X size={24} strokeWidth={1.5} aria-hidden /></button>
        </div>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          {hit.length === 0 && <p className="m-0 text-[13px] text-ui-text-secondary">No rows with this status now.</p>}
          {hit.map(r => (
            <div key={r.id} className="rounded-[8px] border border-solid border-ui-divider bg-ui-surface p-4">
              <p className={`m-0 mb-3 text-[14px] font-semibold ${HEADING}`}>{typeLabel(r.type) ?? r.type}{r.pfCode ? ` · ${r.pfCode}` : ''}</p>
              <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
                {fields(r).map(([k, v]) => (
                  <div key={k} className="flex min-w-0 flex-col">
                    <dt className="text-[11px] text-ui-text-secondary">{k}</dt>
                    <dd className="m-0 break-words text-[13px] text-ui-body">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </ModalPanel>
  );
}

const DATE_COLS = ['std', 'etd', 'rtd', 'rtr', 'rdy', 'ftd', 'snd'] as const;
type DateCol = (typeof DATE_COLS)[number] | 'target';
const HIDDEN_DATES_KEY = 'tlines-board:hidden-date-cols';

/** Which date columns this person hid in the card's Production table — their own choice, kept per browser. */
function useHiddenDateCols(): [Set<DateCol>, (k: DateCol | 'hide_all' | 'show_all') => void] {
  const [hidden, setHidden] = React.useState<Set<DateCol>>(() => new Set());
  React.useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(HIDDEN_DATES_KEY) ?? '[]'); if (Array.isArray(v)) setHidden(new Set(v as DateCol[])); } catch { /* none */ }
  }, []);
  const toggle = React.useCallback((k: DateCol | 'hide_all' | 'show_all') => {
    setHidden(prev => {
      const next = k === 'hide_all' ? new Set<DateCol>([...DATE_COLS, 'target']) : k === 'show_all' ? new Set<DateCol>() : new Set(prev);
      if (k !== 'hide_all' && k !== 'show_all') { if (next.has(k)) next.delete(k); else next.add(k); }
      try { localStorage.setItem(HIDDEN_DATES_KEY, JSON.stringify([...next])); } catch { /* private mode */ }
      return next;
    });
  }, []);
  return [hidden, toggle];
}

function RowsTable({ tab, rows, money, today, focus = null, onOpenRow, sent }: { tab: Extract<CardTab, { view: 'items' }>; rows: CardItemDetail[]; money: MoneyLevel; today: string; focus?: CardFocus | null; onOpenRow?: (r: CardItemDetail) => void; sent?: Set<string> }) {
  // Rows a status chip pointed at: highlighted, the first scrolled into view.
  const isFocus = (r: CardItemDetail) => !!focus && matchesFocus(focus, r);
  const firstFocus = React.useRef<HTMLTableRowElement>(null);
  React.useEffect(() => { firstFocus.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [focus]);
  const pf = money === 'all' || money === 'pf';
  const po = money === 'all' || money === 'po';
  const has = (k: keyof CardItemDetail) => rows.some(r => r[k] !== undefined);
  // The PF code alone for the T-Lines side (Roles page → See PF codes in dashboard card tables).
  const pfCodes = !pf && has('pfCode');
  const [hiddenDates, toggleDate] = useHiddenDateCols();
  const sentCount = rows.filter(r => sent?.has(r.id)).length;
  type Col = { label: string; cell: (r: CardItemDetail) => React.ReactNode; num?: boolean; total?: (rs: CardItemDetail[]) => string };
  const sumOf = (k: 'pfUsd' | 'pfTl' | 'poUsd' | 'poTl' | 'expensesUsd' | 'paidUsd' | 'remainingUsd' | 'remainingTl', cur: string) =>
    (rs: CardItemDetail[]) => money_(rs.reduce((a, r) => a + (r[k] ?? 0), 0), cur);
  const cols: Col[] =
    tab.key === 'po_pf' ? [
      { label: 'Order type', cell: r => typeLabel(r.orderType) ?? '—' },
      ...(pf ? [
        { label: 'Vendor', cell: (r: CardItemDetail) => r.vendor || '—' },
        { label: 'PF code', cell: (r: CardItemDetail) => r.pfCode || '—' },
        { label: 'PF signed', cell: (r: CardItemDetail) => typeLabel(r.pfSign ?? null) ?? '—' },
      ] : pfCodes ? [{ label: 'PF code', cell: (r: CardItemDetail) => r.pfCode || '—' }] : []),
      { label: 'PO signed', cell: r => typeLabel(r.poSign) ?? '—' },
      ...(po && has('poGroupUsd') ? [
        { label: 'PO / USD (type)', num: true, cell: (r: CardItemDetail) => (r.poGroupUsd ? money_(r.poGroupUsd, 'USD') : ''), total: (rs: CardItemDetail[]) => money_(rs.reduce((a, r) => a + (r.poGroupUsd ?? 0), 0), 'USD') },
      ] : []),
      ...(money === 'all' && has('typeMarginUsd') ? [
        { label: 'Margin $ (type)', num: true, cell: (r: CardItemDetail) => (r.typeMarginUsd != null ? money_(r.typeMarginUsd, 'USD') : ''), total: (rs: CardItemDetail[]) => money_(rs.reduce((a, r) => a + (r.typeMarginUsd ?? 0), 0), 'USD') },
      ] : []),
      ...(money === 'all' && has('multiplier') ? [
        { label: 'Multiplier', num: true, cell: (r: CardItemDetail) => (r.multiplier ? `${r.multiplier}X` : ''), total: (rs: CardItemDetail[]) => { const po = rs.reduce((a, r) => a + (r.poGroupUsd ?? 0), 0); const pf = rs.reduce((a, r) => a + (r.pfUsd ?? 0), 0); return po && pf ? `${Math.round((po / pf) * 10) / 10}X` : ''; } },
      ] : []),
      ...(pf && has('pfUsd') ? [
        { label: 'PF $', num: true, cell: (r: CardItemDetail) => money_(r.pfUsd, 'USD'), total: sumOf('pfUsd', 'USD') },
        { label: 'PF TL', num: true, cell: (r: CardItemDetail) => money_(r.pfTl, 'TL'), total: sumOf('pfTl', 'TL') },
      ] : []),
      ...(po ? [
        { label: 'Invoice $', num: true, cell: (r: CardItemDetail) => money_(r.poUsd, 'USD'), total: sumOf('poUsd', 'USD') },
        { label: 'Invoice TL', num: true, cell: (r: CardItemDetail) => money_(r.poTl, 'TL'), total: sumOf('poTl', 'TL') },
        { label: 'Invoice', cell: (r: CardItemDetail) => [r.invoiceNo, fmtDate(r.invoiceDate)].filter(Boolean).join(' · ') || '—' },
      ] : []),
      ...(money === 'all' ? [
        { label: 'Paid $', num: true, cell: (r: CardItemDetail) => money_(r.paidUsd, 'USD'), total: sumOf('paidUsd', 'USD') },
        ...(has('remainingUsd') ? [
          { label: 'Remaining $', num: true, cell: (r: CardItemDetail) => money_(r.remainingUsd, 'USD'), total: sumOf('remainingUsd', 'USD') },
          { label: 'Remaining TL', num: true, cell: (r: CardItemDetail) => money_(r.remainingTl, 'TL'), total: sumOf('remainingTl', 'TL') },
        ] : []),
      ] : []),
    ] : tab.key === 'production' ? [
      // As the Trust System / Excel rows: status in its colours, every date, the container — and for
      // the general manager what is still to pay (PF side: never shown to the T-Lines side).
      { label: 'Order type', cell: r => typeLabel(r.orderType) ?? '—' },
      ...(pf ? [
        { label: 'Vendor', cell: (r: CardItemDetail) => r.vendor || '—' },
        { label: 'PF code', cell: (r: CardItemDetail) => r.pfCode || '—' },
      ] : pfCodes ? [{ label: 'PF code', cell: (r: CardItemDetail) => r.pfCode || '—' }] : []),
      { label: 'Status', cell: r => <StatusPill status={r.status} /> },
      { label: 'Note', cell: r => r.note || '—' },
      ...DATE_COLS.filter(k => !hiddenDates.has(k)).map(k => ({ label: k.toUpperCase(), cell: (r: CardItemDetail) => fmtDate(r.dates[k]) ?? '—' })),
      { label: 'Container', cell: r => (r.container?.no ? [r.container.no, fmtDate(r.container.departure)].filter(Boolean).join(' · ') : '—') },
      ...(rows.some(r => r.dates.target) && !hiddenDates.has('target') ? [{ label: 'Target', cell: (r: CardItemDetail) => fmtDate(r.dates.target) ?? '—' }] : []),
      ...(money === 'all' ? [
        ...(has('poGroupUsd') ? [{ label: 'PO / USD (type)', num: true, cell: (r: CardItemDetail) => (r.poGroupUsd ? money_(r.poGroupUsd, 'USD') : ''), total: (rs: CardItemDetail[]) => money_(rs.reduce((a, r) => a + (r.poGroupUsd ?? 0), 0), 'USD') }] : []),
        ...(has('pfUsd') ? [{ label: 'PF $', num: true, cell: (r: CardItemDetail) => money_(r.pfUsd, 'USD'), total: sumOf('pfUsd', 'USD') }] : []),
        ...(has('multiplier') ? [{ label: 'Multiplier', num: true, cell: (r: CardItemDetail) => (r.multiplier ? `${r.multiplier}X` : ''), total: (rs: CardItemDetail[]) => { const po = rs.reduce((a, r) => a + (r.poGroupUsd ?? 0), 0); const pfs = rs.reduce((a, r) => a + (r.pfUsd ?? 0), 0); return po && pfs ? `${Math.round((po / pfs) * 10) / 10}X` : ''; } }] : []),
        ...(has('typeMarginUsd') ? [{ label: 'Margin $ (type)', num: true, cell: (r: CardItemDetail) => (r.typeMarginUsd != null ? money_(r.typeMarginUsd, 'USD') : ''), total: (rs: CardItemDetail[]) => money_(rs.reduce((a, r) => a + (r.typeMarginUsd ?? 0), 0), 'USD') }] : []),
        ...(has('remainingUsd') ? [
          { label: 'Paid $', num: true, cell: (r: CardItemDetail) => money_(r.paidUsd, 'USD'), total: sumOf('paidUsd', 'USD') },
          { label: 'Remaining $', num: true, cell: (r: CardItemDetail) => money_(r.remainingUsd, 'USD'), total: sumOf('remainingUsd', 'USD') },
          { label: 'Remaining TL', num: true, cell: (r: CardItemDetail) => money_(r.remainingTl, 'TL'), total: sumOf('remainingTl', 'TL') },
        ] : []),
      ] : []),
    ] : [
      { label: 'Container', cell: r => r.container?.no || '—' },
      { label: 'Status', cell: r => typeLabel(r.container?.status ?? null) ?? '—' },
      { label: 'Carrier / vessel', cell: r => [r.container?.carrier, r.container?.vessel].filter(Boolean).join(' · ') || '—' },
      { label: 'Departure', cell: r => fmtDate(r.container?.departure) ?? '—' },
      { label: 'ETA', cell: r => fmtDate(r.container?.eta) ?? '—' },
      { label: 'Arrived', cell: r => fmtDate(r.container?.arrival) ?? (r.container?.departure && r.container.departure.slice(0, 10) <= today ? 'On the way' : '—') },
      { label: 'To', cell: r => typeLabel(r.container?.destination ?? null) ?? '—' },
    ];
  const shown = tab.key === 'shipping' ? rows.filter(r => r.container) : rows;
  const totals = cols.some(c => c.total);
  return (
    <Panel title={tab.title}>
      {sentCount > 0 && (
        <p className="m-0 rounded-[6px] px-3 py-2 text-[13px]" style={{ background: 'var(--status-t9-bg)', color: 'var(--status-t9-fg)' }}>
          <strong>Part of this project was shipped early.</strong> The {sentCount} green row{sentCount === 1 ? '' : 's'} marked “Already shipped” left with that shipment — {sentCount === 1 ? 'it is' : 'they are'} on the Partial Shipped card and {sentCount === 1 ? 'is' : 'are'} done. The other rows are still to be shipped.
        </p>
      )}
      {tab.key === 'production' && (
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ui-text-secondary" role="group" aria-label="Date columns to show">
          <span>Date columns (your choice, kept on this browser):</span>
          {[...DATE_COLS, 'target' as const].map(k => {
            const on = !hiddenDates.has(k);
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => toggleDate(k)}
                className={`rounded-full border border-solid px-2 py-0.5 text-[11px] font-semibold ${on ? 'border-[var(--ui-btn-solid)] bg-[var(--ui-btn-solid)] text-[var(--ui-btn-solid-fg)]' : 'border-ui-divider bg-transparent text-ui-text-secondary line-through'}`}>
                {k === 'target' ? 'Target' : k.toUpperCase()}
              </button>
            );
          })}
          <button type="button" onClick={() => toggleDate(hiddenDates.size ? 'show_all' : 'hide_all')} className="ml-1 text-[11px] font-semibold text-ui-link underline">
            {hiddenDates.size ? 'Show all dates' : 'Hide all dates'}
          </button>
        </div>
      )}
      <div className="overflow-x-auto rounded-[8px] border border-solid border-ui-divider bg-ui-page-bg">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-solid border-ui-divider text-[12px] text-ui-text-secondary">
              <th className="px-4 py-2.5 font-medium">Type</th>
              {cols.map(c => <th key={c.label} className={`whitespace-nowrap px-4 py-2.5 font-medium ${c.num ? 'text-right' : ''}`}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => {
              const hot = isFocus(r);
              // Left with the partial shipment: still listed here, in another colour — done, never late.
              const gone = !!sent?.has(r.id);
              const first = hot && shown.findIndex(isFocus) === i;
              return (
              <tr
                key={r.id} ref={first ? firstFocus : undefined}
                tabIndex={onOpenRow ? 0 : undefined} title={onOpenRow ? 'Open this row' : undefined}
                onClick={onOpenRow ? () => onOpenRow(r) : undefined}
                onKeyDown={onOpenRow ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenRow(r); } } : undefined}
                className={`border-b border-solid border-ui-divider align-top text-ui-body last:border-b-0 ${onOpenRow ? 'cursor-pointer hover:bg-ui-hover-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ui-focus-ring' : ''} ${hot ? 'bg-[var(--status-t7-bg)] outline-2 -outline-offset-2 outline-[var(--status-t7-fg)]' : ''}`}
                style={gone && !hot ? { background: 'var(--status-t9-bg)', color: 'var(--status-t9-fg)' } : undefined}
              >
                <td className="px-4 py-2.5">
                  <span className="font-semibold">{typeLabel(r.type) ?? r.type}</span>
                  {gone && <span className="ml-1.5 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--status-t9-fg)', color: 'var(--status-t9-bg)' }} title="This row already left with the partial shipment (see the Partial Shipped card). It is done — never counted as late.">Already shipped</span>}
                  {r.source && r.source !== 'project' && <span className="ml-1.5 text-[11px] text-ui-text-secondary">({typeLabel(r.source)})</span>}
                  {r.description && <span className="block max-w-[260px] truncate text-[11px] text-ui-text-secondary" title={r.description}>{r.description}</span>}
                </td>
                {cols.map(c => <td key={c.label} className={`px-4 py-2.5 ${c.num ? 'whitespace-nowrap text-right tabular-nums' : ''}`}>{c.cell(r)}</td>)}
              </tr>
              );
            })}
          </tbody>
          {totals && (
            <tfoot>
              <tr className="border-t border-solid border-ui-divider font-semibold text-ui-body">
                <td className="px-4 py-2.5">Total</td>
                {cols.map(c => <td key={c.label} className={`px-4 py-2.5 ${c.num ? 'whitespace-nowrap text-right tabular-nums' : ''}`}>{c.total ? c.total(shown) : ''}</td>)}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="m-0 text-[12px] text-ui-text-secondary">
        {rows.some(i => i.source === 'trust') ? 'Live from the Trust System.' : 'From the production board.'}{money === 'po' ? ' Prices: PO only.' : money === 'pf' ? ' Prices: PF only.' : ''}
      </p>
    </Panel>
  );
}

function InstallDetail({ installs }: { installs: CardInstall[] }) {
  return (
    <Panel title="Installation">
      {installs.map((i, n) => (
        <Section key={n} title={installs.length > 1 ? `#${i.label}` : undefined}>
          <Fields rows={[
            ['Planned', [fmtDate(i.start), fmtDate(i.finish)].filter(Boolean).join(' → ') || null], ['Status', i.status],
            ['Team', [i.team, i.teamSize ? `${i.teamSize} people` : null].filter(Boolean).join(' · ') || null], ['PM', i.pm],
            ['Scope', i.scope], ['Confidence', i.confidence], ['Blockers', i.blockers], ['Notes', i.notes],
          ]} />
        </Section>
      ))}
    </Panel>
  );
}

function FinanceDetail({ finance: f }: { finance: CardMoney }) {
  const pair = (usd?: number, tl?: number) => [usd ? money_(usd, 'USD') : null, tl ? money_(tl, 'TL') : null].filter(Boolean).join(' · ') || null;
  const cur = (r?: Record<string, number>) => (r ? Object.entries(r).filter(([, v]) => v).map(([c, v]) => money_(v, c)).join(' · ') || null : null);
  const po = f.level === 'all' || f.level === 'po';
  const pf = f.level === 'all' || f.level === 'pf';
  return (
    <Panel title="Finance">
      {po && (
        <Section title="Client side (PO)">
          <Fields rows={[
            ['PO total (PO documents)', f.poUsd ? money_(f.poUsd, 'USD') : (f.poDocs?.length ? '$0' : 'No PO document yet')],
            ...(f.poDocs ?? []).map(d => [`  ${d.type} PO v${d.version} · ${d.status}`, money_(d.usd, 'USD')] as [string, string | null]),
            ['Invoiced (production rows)', pair(f.invoicedUsd, f.invoicedTl)],
            ['Deal value', f.dealValue ? money_(f.dealValue, f.currency ?? 'USD') : null],
            ...(f.level === 'all' ? [['Paid', pair(f.paidUsd, f.paidTl)] as [string, string | null]] : []),
          ]} />
        </Section>
      )}
      {pf && (
        <Section title="Supplier side (PF)">
          <Fields rows={[
            ['PF total', pair(f.pfUsd, f.pfTl)], ['Production expenses', pair(f.expensesUsd, f.expensesTl)],
            ['Supplier invoices', cur(f.supplierInvoices)], ['Supplier payments', cur(f.supplierPayments)],
            ['Supplier balance', cur(f.supplierBalance)], ['Trust expenses', cur(f.trustExpenses)],
          ]} />
        </Section>
      )}
      {f.level === 'all' && (
        <Section title="Result">
          <Fields rows={[
            ['Margin (PO − PF − expenses, USD)', f.marginUsd != null ? money_(f.marginUsd, 'USD') : null],
            ['PO and PF from', f.source === 'trust' ? 'Trust System (live)' : f.source === 'app' ? 'Our PO documents' : null],
            ['Margin %', f.marginUsd != null && f.poUsd ? `${Math.round((f.marginUsd / f.poUsd) * 1000) / 10}%` : null],
            ['TL costs (not in the margin yet)', (f.pfTl || 0) + (f.expensesTl || 0) ? money_((f.pfTl || 0) + (f.expensesTl || 0), 'TL') : null],
            ['Margin target', f.marginTarget != null ? `${f.marginTarget}%` : null],
          ]} />
        </Section>
      )}
    </Panel>
  );
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      {title && <h4 className="m-0 text-[13px] font-semibold uppercase tracking-[0.6px] text-ui-text-secondary">{title}</h4>}
      {children}
    </div>
  );
}

function ItemsTable({ tab, today }: { tab: Extract<CardTab, { view: 'items' }>; today: string }) {
  const cols: { label: string; cell: (i: TrustItem) => React.ReactNode }[] =
    tab.key === 'po_pf' ? [
      { label: 'PF code', cell: i => i.pfCode || '—' },
      { label: 'PF signed', cell: i => typeLabel(i.pfSignStatus ?? null) ?? '—' },
      { label: 'PO signed', cell: i => typeLabel(i.poSignStatus ?? null) ?? '—' },
    ] : tab.key === 'production' ? [
      { label: 'Production status', cell: i => typeLabel(i.status) ?? '—' },
    ] : [
      { label: 'Container', cell: i => i.containerNo || '—' },
      { label: 'Container date', cell: i => fmtDate(i.containerDate) },
      { label: 'Shipped', cell: i => (isShipped(i, today) ? 'Yes' : i.containerNo ? 'Not yet' : '—') },
    ];
  return (
    <Panel title={tab.title}>
      <div className="overflow-x-auto rounded-[8px] border border-solid border-ui-divider bg-ui-page-bg">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-solid border-ui-divider text-[12px] text-ui-text-secondary">
              <th className="px-4 py-2.5 font-medium">Type</th>
              {cols.map(c => <th key={c.label} className="px-4 py-2.5 font-medium">{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {tab.items.map((i, n) => (
              <tr key={n} className="border-b border-solid border-ui-divider text-ui-body last:border-b-0">
                <td className="px-4 py-2.5 font-semibold">{typeLabel(i.type) ?? '—'}</td>
                {cols.map(c => <td key={c.label} className="px-4 py-2.5">{c.cell(i)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="m-0 text-[12px] text-ui-text-secondary">From the Trust System.</p>
    </Panel>
  );
}

function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h3 className={`m-0 text-[18px] font-semibold leading-[1.35] ${HEADING}`}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Fields({ rows }: { rows: [string, string | null | undefined][] }) {
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-8 gap-y-3 rounded-[8px] bg-ui-page-bg p-5 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-[12px] text-ui-text-secondary">{label}</dt>
          <dd className="m-0 truncate text-[14px] font-medium text-ui-body">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

const ACTION = `flex h-9 items-center gap-2 rounded-[6px] border border-solid border-ui-divider bg-ui-surface-elevated px-4 text-[13px] font-semibold no-underline hover:bg-ui-hover-bg ${HEADING}`;
const ActionButton = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) =>
  <button type="button" onClick={onClick} className={ACTION}>{children}</button>;
const ActionLink = ({ href, children }: { href: string; children: React.ReactNode }) =>
  <Link href={href} className={ACTION}>{children}</Link>;

/** A price, or — when there is none. */
const money_ = (v: number | null | undefined, cur: string) => (v ? money(v, cur) : '—');
const money = (v: number, cur: string) =>
  `${cur === 'USD' ? '$' : cur === 'EUR' ? '€' : ''}${Math.round(v).toLocaleString('en-US')}${cur === 'TL' ? ' TL' : ''}`;
