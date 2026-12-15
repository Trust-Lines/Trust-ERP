'use client';

import { Building2, CalendarClock, CircleDollarSign, FileText, MapPin, Megaphone, User, UserCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { HEADING } from '@/components/platform/shared/panelStyles';
import { formatMoney } from '@/lib/sales/documents';
import { REGIONS } from '@/lib/regions';
import type { EstimateSummary } from '@/components/platform/sales/DealDocuments';
import type { Deal, ProspectInfo } from './types';
import type { DealKind } from './useDealRecord';

const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const day = (v: unknown) => {
  const s = typeof v === 'string' ? v.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? DAY.format(new Date(`${s}T00:00:00`)) : null;
};
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);

const ESTIMATE_STATUS: Record<string, string> = {
  draft: 'Draft', sent: 'Sent', accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired', superseded: 'Superseded',
};

/**
 * The deal at a glance — the few things a salesperson needs before anything else, read-only.
 * Every value is edited in the field cards right below; empty ones say what's missing.
 */
export function DealSummary({ kind, opp, prospect, contactLabel, assignees, estimate }: {
  kind: DealKind;
  opp: Deal;
  prospect: ProspectInfo | null;
  contactLabel: string;
  assignees: { id: string; full_name: string }[];
  estimate: EstimateSummary | undefined;
}) {
  const isOpp = kind === 'opportunity';
  const person = (id: unknown) => (typeof id === 'string' && id ? assignees.find(a => a.id === id)?.full_name ?? null : null);
  const currency = txt(opp.currency) ?? 'USD';
  const value = typeof opp.estimated_value === 'number' || (typeof opp.estimated_value === 'string' && opp.estimated_value !== '')
    ? formatMoney(Number(opp.estimated_value), ['USD', 'EUR', 'TRY', 'GBP'].includes(currency) ? currency : 'USD') : null;
  const region = REGIONS.find(r => r.code === opp.region)?.label ?? txt(opp.region);
  const place = [txt(opp.formatted_address), txt(opp.state)].filter(Boolean).join(' · ') || null;
  const client = prospect?.display_name ?? null;
  const brand = txt(opp.brand) ?? prospect?.brand_name ?? null;
  const contact = contactLabel || txt(opp.direct_contact_raw);
  const nextAction = txt(opp.next_action);
  const nextDate = day(opp.next_action_date);

  const items: { icon: typeof User; label: string; value: string | null; sub?: string | null; missing?: string; wide?: boolean }[] = [
    { icon: Building2, label: 'Client', value: client ?? brand, sub: client && brand && brand !== client ? brand : null, missing: 'No client linked' },
    { icon: User, label: 'Contact', value: contact, missing: 'Add a contact' },
    { icon: MapPin, label: 'Location', value: place, sub: region, missing: 'Add the address', wide: true },
    { icon: CircleDollarSign, label: 'Deal size', value: value, missing: 'Add the deal size' },
    isOpp
      ? { icon: UserCheck, label: 'Sales owner', value: person(opp.sales_owner_id), sub: person(opp.marketing_owner_id) ? `Marketing: ${person(opp.marketing_owner_id)}` : null, missing: 'Unassigned' }
      : { icon: UserCheck, label: 'Assignee', value: person(opp.assigned_to), missing: 'Unassigned' },
    { icon: Megaphone, label: 'Source', value: txt(opp.source_raw_label) ?? txt(opp.source_label), sub: txt(opp.external_stage_label) ? `ClickUp: ${txt(opp.external_stage_label)}` : null, missing: 'Unknown' },
    { icon: CalendarClock, label: 'Next step', value: nextAction ?? nextDate, sub: nextAction ? nextDate : null, missing: 'Nothing planned', wide: true },
  ];
  // Only for people who can see estimates (Sales roles) — undefined hides it.
  if (isOpp && estimate !== undefined) {
    items.push({
      icon: FileText, label: 'Estimate',
      value: estimate ? `${estimate.number} · ${formatMoney(estimate.total, estimate.currency)}` : null,
      sub: estimate ? ESTIMATE_STATUS[estimate.status] ?? estimate.status : null,
      missing: 'Not made yet',
    });
  }

  return (
    <section aria-label="Deal summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-[8px] border border-ui-divider bg-ui-divider md:grid-cols-4">
      {items.map(it => (
        <div key={it.label} className={cn('flex min-w-0 flex-col gap-0.5 bg-ui-page-bg px-3.5 py-3', it.wide && 'col-span-2 md:col-span-1')}>
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ui-text-secondary">
            <it.icon className="size-3.5" aria-hidden /> {it.label}
          </span>
          {it.value
            ? <span className={cn('truncate text-[14px] font-semibold leading-[1.4]', HEADING)} title={it.value}>{it.value}</span>
            : <span className="text-[13px] font-medium leading-[1.5] text-ui-text-disabled">{it.missing}</span>}
          {it.value && it.sub && <span className="truncate text-[12px] text-ui-text-secondary" title={it.sub}>{it.sub}</span>}
        </div>
      ))}
    </section>
  );
}
