'use client';

// Projects → New project (short form): everything the Trust Lines team needs, nothing more.
// Saving opens the project (number + Dropbox folders); sending it to the Trust System is a
// separate step on the project page ("Send to Trust").
// From the dashboard (from="dashboard") the person also picks where it starts: Clients Opportunity
// or Finalization keep it on the T-Lines side; "Send to Trust now" opens it in the Trust System too.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { PageCrumbs } from '@/components/platform/shared/PageCrumbs';
import { Select } from '@/components/platform/shared/Select';
import { REGIONS, SERVICE_LINES } from '@/lib/regions';
import { US_STATES } from '@/lib/usStates';
import { QUICK_TYPES, START_STAGES, START_STAGE_LABEL, type StartStage } from '@/lib/projects/quickOpenShared';
import type { RequiredField } from '@/lib/settings/projectRequired';
import { DateInput } from '@/components/ui/date-input';

type Person = { id: string; name: string };

export function QuickProjectForm({ required = [], currentUserId, tlinesPms, trustlinesPms, from = 'projects', canSendToTrust = false, onDone, onCancel }: {
  /** Production Board side panel (from="board"): called after the project is open / on Cancel. */
  onDone?: (project: { id: string; code: string }) => void; onCancel?: () => void;
  /** What an admin made required (Settings → Project form). Region and service line always are. */
  required?: RequiredField[]; currentUserId: string; tlinesPms: Person[]; trustlinesPms: Person[];
  /** Where the form was opened: the dashboard version asks where the project starts and goes back there. */
  from?: 'projects' | 'dashboard' | 'board'; canSendToTrust?: boolean;
}) {
  const onBoard = from === 'dashboard';
  const inPanel = from === 'board';
  const backHref = onBoard ? '/dashboard' : '/projects';
  const stages = START_STAGES.filter(s => s !== 'trust' || canSendToTrust);
  const [startStage, setStartStage] = useState<StartStage>('opportunity');
  const need = new Set(required);
  const req = (k: RequiredField) => (need.has(k) ? ' required' : '');
  const router = useRouter();
  const [region, setRegion] = useState('');
  const [serviceLine, setServiceLine] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [city, setCity] = useState('');
  const [street, setStreet] = useState('');
  const [state, setState] = useState('');
  const [types, setTypes] = useState<string[]>([]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [estDelivery, setEstDelivery] = useState('');
  // A T-Lines PM opening a project is its PM unless they pick someone else.
  const [tlinesPmId, setTlinesPmId] = useState(tlinesPms.some(p => p.id === currentUserId) ? currentUserId : '');
  const [trustlinesPmId, setTrustlinesPmId] = useState('');
  const [busy, setBusy] = useState(false);
  const [serverMissing, setServerMissing] = useState<string[]>([]);

  const amountOk = (t: string) => Number(amounts[t]) > 0;
  const amountBad = (t: string) => (amounts[t] ?? '') !== '' && !amountOk(t);
  const missing = [
    !region && 'Region', !serviceLine && 'Service line',
    need.has('customerName') && !customerName.trim() && 'Customer name',
    need.has('city') && !city.trim() && 'City', need.has('street') && !street.trim() && 'Street',
    need.has('state') && !state && 'State', need.has('types') && !types.length && 'At least one type',
    need.has('typeAmounts') && types.some(t => !amountOk(t)) && 'An amount for every type',
    types.some(amountBad) && 'Amounts must be above 0',
    need.has('estDeliveryDate') && !estDelivery && 'Estimated delivery date',
    need.has('tlinesPm') && !tlinesPmId && 'T-Lines PM', need.has('trustlinesPm') && !trustlinesPmId && 'Trust Lines PM',
  ].filter(Boolean) as string[];
  const total = types.reduce((s, t) => s + (Number(amounts[t]) || 0), 0);

  function toggleType(t: string) {
    setTypes(cur => (cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t]));
  }

  async function submit() {
    if (missing.length || busy) return;
    setBusy(true);
    setServerMissing([]);
    try {
      const res = await fetch('/api/projects/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          region, serviceLine, customerName, city, street, state, categories: types,
          categoryValues: Object.fromEntries(types.filter(t => (amounts[t] ?? '') !== '').map(t => [t, Number(amounts[t])])),
          estDeliveryDate: estDelivery, tlinesPmId, trustlinesPmId,
          ...(onBoard ? { startStage } : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setServerMissing(Array.isArray(body.missing) ? body.missing : []);
        toast.error(body.error ?? 'Could not open the project');
        return;
      }
      const folders = body.project.dropbox === 'pending' ? 'Dropbox folders could not be made yet — ops will see it.' : 'Dropbox folders are ready.';
      if (onBoard) {
        if (body.trust && !body.trust.ok) {
          toast.warning(`${body.project.code} is open on the dashboard, but not in Trust yet`, {
            description: `${body.trust.error}${body.trust.missing?.length ? ': ' + body.trust.missing.join(', ') : ''}. Use Send to Trust on the project page. ${folders}`,
          });
        } else if (body.stageError) {
          toast.warning(body.stageError);
        } else {
          toast.success(`${body.project.code} is open`, {
            description: `${body.trust?.ok ? 'Opened in the Trust System too — it shows on the dashboard and in Supply.' : 'On the dashboard, T-Lines side — not in Trust.'} ${folders}`,
          });
        }
        router.push('/dashboard');
        router.refresh();
        return;
      }
      toast.success(`${body.project.code} is open`, {
        description: `${folders} Send it to Trust from the project page when you are ready.`,
      });
      if (inPanel) { onDone?.(body.project); return; }
      router.push(`/projects/${body.project.id}`);
    } catch {
      toast.error('Could not reach the server — try again');
    } finally {
      setBusy(false);
    }
  }

  const label = 'form-label';
  return (
    <div style={{ maxWidth: 760 }}>
      {!inPanel && <>
      <PageCrumbs items={[onBoard ? { label: 'Dashboard', href: '/dashboard' } : { label: 'Projects', href: '/projects' }, { label: 'New project' }]} />
      <h1 className="m-0 mt-2 text-[28px] font-semibold leading-[1.35] text-[var(--color-secondary-700)] dark:text-ui-heading">New project</h1>
      <p className="m-0 mb-5 text-[13px] text-ui-body">
        {onBoard
          ? <>Opens the project with the next free number and its Dropbox folders, on the dashboard. It goes to the Trust System only if you pick <strong>Send to Trust now</strong>.</>
          : <>Opens the project with the next free number and its Dropbox folders. It goes to the Trust System only when you press <strong>Send to Trust</strong> on the project page.</>}
      </p>
      </>}
      {inPanel && (
        <p className="m-0 mb-4 text-[13px] text-ui-body">
          Opens the project with the next free number and its Dropbox folders. It shows on the board with an empty row for each type.
        </p>
      )}

      <form
        onSubmit={e => { e.preventDefault(); void submit(); }}
        className="flex flex-col gap-4 rounded-[8px] border border-ui-divider bg-ui-surface-elevated p-5"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><label className={`${label} required`} htmlFor="qp-region">Region</label>
            <Select id="qp-region" className="form-input" value={region} onChange={e => setRegion(e.target.value)}>
              <option value="">—</option>
              {REGIONS.map(r => <option key={r.code} value={r.code}>{r.label}</option>)}
            </Select></div>
          <div><label className={`${label} required`} htmlFor="qp-line">Service line</label>
            <Select id="qp-line" className="form-input" value={serviceLine} onChange={e => setServiceLine(e.target.value)}>
              <option value="">—</option>
              {SERVICE_LINES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select></div>
        </div>

        <div><label className={`${label}${req('customerName')}`} htmlFor="qp-customer">Customer name</label>
          <input id="qp-customer" className="form-input" value={customerName} maxLength={120}
            onChange={e => setCustomerName(e.target.value)} placeholder="e.g. Karan Singh" /></div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div><label className={`${label}${req('city')}`} htmlFor="qp-city">City</label>
            <input id="qp-city" className="form-input" value={city} maxLength={80} onChange={e => setCity(e.target.value)} /></div>
          <div><label className={`${label}${req('street')}`} htmlFor="qp-street">Street</label>
            <input id="qp-street" className="form-input" value={street} maxLength={160} onChange={e => setStreet(e.target.value)} /></div>
          <div><label className={`${label}${req('state')}`} htmlFor="qp-state">State</label>
            <Select id="qp-state" className="form-input" value={state} onChange={e => setState(e.target.value)}>
              <option value="">—</option>
              {US_STATES.map(s => <option key={s.abbr} value={s.abbr}>{s.name} ({s.abbr})</option>)}
            </Select></div>
        </div>

        <fieldset className="m-0 border-0 p-0">
          <legend className={`${label}${req('types')}`}>Types and their amounts (USD, sale price)</legend>
          <div className="flex flex-wrap gap-2">
            {QUICK_TYPES.map(t => {
              const on = types.includes(t);
              return (
                <button key={t} type="button" aria-pressed={on} onClick={() => toggleType(t)}
                  className={`btn btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`}>{t}</button>
              );
            })}
          </div>
          {types.length > 0 && (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {types.map(t => (
                <div key={t}>
                  <label className={`${label}${req('typeAmounts')}`} htmlFor={`qp-amt-${t}`}>{t}</label>
                  <input id={`qp-amt-${t}`} className="form-input" type="number" min="0" step="0.01" inputMode="decimal"
                    value={amounts[t] ?? ''} onChange={e => setAmounts(a => ({ ...a, [t]: e.target.value }))}
                    aria-invalid={amountBad(t) || (need.has('typeAmounts') && !amountOk(t))} />
                </div>
              ))}
            </div>
          )}
          {total > 0 && <p className="m-0 mt-2 text-[12px] text-ui-body">Total: ${total.toLocaleString('en-US', { maximumFractionDigits: 2 })}</p>}
        </fieldset>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div><label className={`${label}${req('estDeliveryDate')}`} htmlFor="qp-etd">Estimated delivery date</label>
            <DateInput id="qp-etd" className="form-input" type="date" value={estDelivery} onChange={e => setEstDelivery(e.target.value)} /></div>
          <div><label className={`${label}${req('tlinesPm')}`} htmlFor="qp-tpm">T-Lines PM</label>
            <Select id="qp-tpm" className="form-input" value={tlinesPmId} onChange={e => setTlinesPmId(e.target.value)}>
              <option value="">—</option>
              {tlinesPms.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select></div>
          <div><label className={`${label}${req('trustlinesPm')}`} htmlFor="qp-trpm">Trust Lines PM</label>
            <Select id="qp-trpm" className="form-input" value={trustlinesPmId} onChange={e => setTrustlinesPmId(e.target.value)}>
              <option value="">—</option>
              {trustlinesPms.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select></div>
        </div>

        {onBoard && (
          <fieldset className="m-0 border-0 p-0">
            <legend className={label}>Starts in</legend>
            <div className="flex flex-col gap-1.5">
              {stages.map(s => (
                <label key={s} className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                  <input type="radio" name="qp-start" value={s} checked={startStage === s} onChange={() => setStartStage(s)} />
                  {START_STAGE_LABEL[s]}
                </label>
              ))}
            </div>
            <p className="m-0 mt-1.5 text-[12px] text-ui-text-secondary">
              {startStage === 'trust'
                ? 'Trust Lines will see it and start working on it; it shows on the dashboard and in Supply. This can’t be undone from here.'
                : 'Stays on the T-Lines side, on the dashboard only. Send it to Trust later by moving its card or from the project page.'}
            </p>
          </fieldset>
        )}

        {(serverMissing.length > 0 || missing.length > 0) && (
          <p role="status" className="m-0 text-[12px] text-ui-body">
            Still needed: {(serverMissing.length ? serverMissing : missing).join(' · ')}
          </p>
        )}

        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary" disabled={missing.length > 0 || busy}>
            {busy ? 'Opening the project…' : 'Open project'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => (inPanel ? onCancel?.() : router.push(backHref))} disabled={busy}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
