'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertTriangle, Ban, CheckCircle2, Columns3, Flag, Search, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageCrumbs } from '@/components/platform/shared/PageCrumbs';
import { HEADING } from '@/components/platform/shared/panelStyles';
import { BOARD_STAGES, BOARD_STAGE_LABEL, type BoardStage } from '@/lib/board/stageOverride';
import type { WonDeal, WonDealsData, WonGroup } from '@/lib/wonDeals/load';
import { isoDateToDMY as fmtDate } from '@/lib/formatters';
import { cn } from '@/lib/utils';

type Tab = 'pending' | 'decided' | 'no_number';
type Action = 'place' | 'not_project' | 'undo';

const region = (r: string | null) => (r ? r.replace(/^TLINES_/, '') : null);
const day = (iso: string | null) => (iso ? fmtDate(iso.slice(0, 10)) : '—');

export function WonDealsClient({ data, loadError, canDecide }: { data: WonDealsData | null; loadError: string | null; canDecide: boolean }) {
  const router = useRouter();
  const [tab, setTab] = React.useState<Tab>('pending');
  const [query, setQuery] = React.useState('');
  const [busy, setBusy] = React.useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const match = (g: { projectNo?: string; deals?: WonDeal[] } & Partial<WonDeal>) => !q
    || JSON.stringify([g.projectNo, g.deals?.map(d => [d.title, d.brand, d.client, d.code]), g.title, g.brand, g.client, g.code]).toLowerCase().includes(q);
  const pending = (data?.pending ?? []).filter(match);
  const decided = (data?.decided ?? []).filter(match);
  const noNumber = (data?.noNumber ?? []).filter(d => match(d));

  async function act(projectNo: string, action: Action, stage?: BoardStage, note?: string) {
    setBusy(projectNo);
    const res = await fetch('/api/won-deals', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectNo, action, stage, note }),
    }).catch(() => null);
    const b = res ? await res.json().catch(() => null) : null;
    setBusy(null);
    if (!res?.ok) { toast.error(b?.error ?? 'Could not save'); return; }
    toast.success(action === 'undo' ? `#${projectNo} is back on the to-decide list`
      : action === 'place' ? `#${projectNo} is on the board in ${BOARD_STAGE_LABEL[stage!]}` : `#${projectNo} marked “not a project”`);
    router.refresh();
  }

  const TABS: [Tab, string, number][] = [
    ['pending', 'To decide', data?.pending.length ?? 0],
    ['decided', 'Decided', data?.decided.length ?? 0],
    ['no_number', 'No project number', data?.noNumber.length ?? 0],
  ];

  return (
    <div className="flex flex-col gap-[30px]">
      <div className="flex flex-col gap-[5px] leading-[1.35]">
        <PageCrumbs items={[{ label: 'T-Lines PM', href: '/tlines-pm' }, { label: 'Won deals — no project', href: '/won-deals' }]} />
        <h1 className={cn('m-0 text-[28px] font-semibold leading-[1.35]', HEADING)}>Won deals — no project</h1>
        <p className="m-0 max-w-[920px] text-[13px] text-ui-body">
          Deals ClickUp closed as won that no system has a project for — not the Trust System, not our projects, not the installation plan.
          ClickUp only says “DEAL CLOSED”, not whether the job is in production, shipped or finished, so the board can’t place them by itself.
          Decide for each one: put it on the board in its stage (Completed for a finished job), or mark it as not a project.
        </p>
      </div>

      {loadError || !data ? (
        <EmptyState icon={<AlertTriangle />} title="Won deals aren’t available" description={loadError ?? 'Could not load the won deals.'} />
      ) : (
        <>
          {data.missingTable && (
            <p className="m-0 rounded-[8px] px-4 py-3 text-[13px]" style={{ background: 'var(--status-t7-bg)', color: 'var(--status-t7-fg)' }}>
              Run migration 172_won_deal_decisions.sql in Supabase to save decisions.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <div role="tablist" aria-label="Won deals" className="flex gap-2">
              {TABS.map(([k, label, n]) => (
                <button
                  key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  className={cn(
                    'cursor-pointer rounded-[6px] border border-solid px-3 py-1.5 text-[13px] font-semibold transition-colors',
                    tab === k ? 'border-[var(--color-secondary-500)] bg-ui-selected-bg text-ui-heading' : 'border-ui-divider bg-ui-input-bg text-ui-body hover:bg-ui-hover-bg',
                  )}
                >
                  {label} <span className="ml-1 text-ui-text-secondary">{n}</span>
                </button>
              ))}
            </div>
            <label className="ml-auto flex h-9 w-[280px] items-center gap-2 rounded-[6px] border border-solid border-ui-input-border bg-ui-input-bg px-3 text-[13px]">
              <Search size={14} aria-hidden className="text-ui-text-secondary" />
              <input
                value={query} onChange={e => setQuery(e.target.value)} placeholder="Search number, address, brand, client"
                aria-label="Search won deals" className="min-w-0 flex-1 bg-transparent outline-none"
              />
            </label>
          </div>

          {tab === 'pending' && (pending.length === 0 ? (
            <EmptyState icon={<CheckCircle2 />} title={q ? 'Nothing matches' : 'Nothing to decide'} description={q ? undefined : 'Every won deal has a project or a decision.'} />
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {pending.map(g => (
                <PendingRow key={g.projectNo} group={g} canDecide={canDecide && !data.missingTable} busy={busy === g.projectNo} onAct={act} />
              ))}
            </ul>
          ))}

          {tab === 'decided' && (decided.length === 0 ? (
            <EmptyState icon={<Flag />} title={q ? 'Nothing matches' : 'No decisions yet'} />
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {decided.map(g => (
                <li key={g.projectNo} className="flex flex-wrap items-start justify-between gap-3 rounded-[8px] border border-solid border-ui-divider bg-ui-surface-elevated p-4">
                  <GroupInfo group={g} />
                  <div className="flex flex-col items-end gap-2 text-[13px]">
                    <span className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold"
                      style={g.decided.decision === 'placed'
                        ? { background: 'var(--status-t9-bg)', color: 'var(--status-t9-fg)' }
                        : { background: 'var(--status-t10-bg)', color: 'var(--status-t10-fg)' }}>
                      {g.decided.decision === 'placed' ? `On the board · ${g.decided.stage ? BOARD_STAGE_LABEL[g.decided.stage] : ''}` : 'Not a project'}
                    </span>
                    <span className="text-[12px] text-ui-text-secondary">
                      {g.decided.decidedByName ?? 'Someone'} · {day(g.decided.decidedAt)}
                    </span>
                    {g.decided.note && <span className="max-w-[320px] text-right text-[12px] text-ui-body">“{g.decided.note}”</span>}
                    {canDecide && (
                      <Button variant="ghost" size="sm" disabled={busy === g.projectNo} onClick={() => void act(g.projectNo, 'undo')}>
                        <Undo2 aria-hidden /> Undo
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ))}

          {tab === 'no_number' && (noNumber.length === 0 ? (
            <EmptyState icon={<CheckCircle2 />} title={q ? 'Nothing matches' : 'Every won deal has a project number'} />
          ) : (
            <>
              <p className="m-0 text-[13px] text-ui-body">These won deals have no project number in ClickUp (or one that isn’t a number). Give each its number in ClickUp; it then shows on “To decide”.</p>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {noNumber.map(d => (
                  <li key={d.id} className="rounded-[8px] border border-solid border-ui-divider bg-ui-surface-elevated px-4 py-3">
                    <DealLine deal={d} />
                  </li>
                ))}
              </ul>
            </>
          ))}
        </>
      )}
    </div>
  );
}

function DealLine({ deal }: { deal: WonDeal }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px]">
      <span className="font-medium text-ui-heading">{deal.title}</span>
      {deal.brand && <span className="text-ui-body">{deal.brand}</span>}
      {deal.client && <span className="text-ui-text-secondary">{deal.client}</span>}
      {deal.code && <span className="text-ui-text-secondary">code {deal.code}</span>}
      {region(deal.region) && <span className="text-ui-text-secondary">{region(deal.region)}</span>}
      <span className="text-ui-text-secondary">won {day(deal.closedAt)}</span>
    </div>
  );
}

function GroupInfo({ group }: { group: WonGroup }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <span className="rounded-[6px] bg-ui-selected-bg px-2 py-0.5 text-[15px] font-semibold text-ui-heading">#{group.projectNo}</span>
        <span className="text-[12px] text-ui-text-secondary">{group.deals.length} won deal{group.deals.length === 1 ? '' : 's'}</span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {group.deals.map(d => <li key={d.id}><DealLine deal={d} /></li>)}
      </ul>
    </div>
  );
}

function PendingRow({ group, canDecide, busy, onAct }: {
  group: WonGroup; canDecide: boolean; busy: boolean;
  onAct: (projectNo: string, action: Action, stage?: BoardStage, note?: string) => Promise<void>;
}) {
  const [stage, setStage] = React.useState<BoardStage | ''>('');
  const [note, setNote] = React.useState('');
  return (
    <li className="flex flex-wrap items-start justify-between gap-4 rounded-[8px] border border-solid border-ui-divider bg-ui-surface-elevated p-4">
      <GroupInfo group={group} />
      {canDecide ? (
        <div className="flex w-[380px] max-w-full flex-col gap-2">
          <div className="flex gap-2">
            <select
              value={stage} onChange={e => setStage(e.target.value as BoardStage | '')} aria-label={`Board stage for #${group.projectNo}`}
              className="h-8 min-w-0 flex-1 rounded-[6px] border border-solid border-ui-input-border bg-ui-input-bg px-2 text-[13px]"
            >
              <option value="">Put on the board in…</option>
              {BOARD_STAGES.map(s => <option key={s} value={s}>{BOARD_STAGE_LABEL[s]}</option>)}
            </select>
            <Button size="sm" disabled={busy || !stage} onClick={() => stage && void onAct(group.projectNo, 'place', stage, note)}>
              <Columns3 aria-hidden /> Place
            </Button>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void onAct(group.projectNo, 'place', 'completed', note)}>
              <CheckCircle2 aria-hidden /> Finished — Completed
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void onAct(group.projectNo, 'not_project', undefined, note)}>
              <Ban aria-hidden /> Not a project
            </Button>
          </div>
          <input
            value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="Note (optional) — why"
            aria-label={`Note for #${group.projectNo}`}
            className="h-8 rounded-[6px] border border-solid border-ui-input-border bg-ui-input-bg px-2 text-[13px]"
          />
        </div>
      ) : (
        <span className="text-[12px] text-ui-text-secondary">Waiting for a decision</span>
      )}
    </li>
  );
}
