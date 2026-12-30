'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InlineNotice } from '@/components/ui/inline-notice';
import { Modal, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { BOARD_STAGES, BOARD_STAGE_LABEL, type BoardStage } from '@/lib/board/stageOverride';
import { cleanPlacementCode, guessPlacementStage, sameJob, type Placement } from '@/lib/board/placements';
import { isoDateToDMY } from '@/lib/formatters';

// CRM Board deal / dashboard strip → "Add to T-Lines board" (board_deal_placements, migration 197).
// One job = one card: pick the job's code ("12P-W-ST2"), the stage it is in, and which Trust System
// projects and installation plan rows are this job — those cards leave the board and this one
// stands for them. Nothing in the Trust System or the plan is changed.

interface Info {
  deal: { id: string; kind: 'opportunity' | 'potential'; title: string | null; brand: string | null; code: string | null; region: string | null; stage: string };
  number: string | null;
  suggestedCode: string | null;
  trustError: string | null;
  trust: { projectNo: string; name: string; address: string | null; status: string | null; takenBy: string | null }[];
  installs: { id: string; projectNo: string | null; name: string | null; branch: string | null; status: string | null; plannedStart: string | null; takenBy: string | null }[];
  placement: Placement | null;
}

/** Today in the viewer's clock, yyyy-mm-dd. */
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function guessStage(info: Info, trustNos: string[], installIds: string[]): BoardStage {
  return guessPlacementStage({
    dealStage: info.deal.stage, today: todayISO(),
    trust: info.trust.filter(t => trustNos.includes(t.projectNo)),
    installs: info.installs.filter(i => installIds.includes(i.id)),
  });
}

export function AddToBoardDialog({ kind, id, open, onOpenChange, onDone }: {
  kind: 'opportunity' | 'potential'; id: string; open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<BoardStage | null>(null);
  const [trustNos, setTrustNos] = useState<string[]>([]);
  const [installIds, setInstallIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setInfo(null); setError(null);
    fetch(`/api/board-placements?${new URLSearchParams({ kind, id })}`)
      .then(async r => { const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error ?? 'Could not load the deal'); return b as Info; })
      .then(b => {
        if (cancelled) return;
        setInfo(b);
        const p = b.placement?.decision === 'placed' ? b.placement : null;
        const c = p?.code ?? b.suggestedCode ?? '';
        setCode(c);
        // New: tick what has the job's number ("490" = Trust 490 = plan #490). Names are never changed.
        setTrustNos(p ? p.trustProjectNos : b.trust.filter(t => !t.takenBy && sameJob(t.projectNo, c)).map(t => t.projectNo));
        setInstallIds(p ? p.installIds : b.installs.filter(i => !i.takenBy && sameJob(i.projectNo, c)).map(i => i.id));
        setStage(p?.stage ?? null);
        setNote(p?.note ?? '');
      })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load the deal'); });
    return () => { cancelled = true; };
  }, [open, kind, id]);

  const cleaned = cleanPlacementCode(code);
  const placed = info?.placement?.decision === 'placed' ? info.placement : null;
  const effectiveStage = stage ?? (info ? guessStage(info, trustNos, installIds) : null);
  const toggle = (list: string[], v: string, set: (l: string[]) => void) => set(list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

  async function save() {
    if (!info || !cleaned || !effectiveStage) return;
    setBusy(true);
    try {
      const res = await fetch('/api/board-placements', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, id, action: 'place', code: cleaned, stage: effectiveStage, trustProjectNos: trustNos, installIds, note }),
      });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error ?? 'Could not add it to the board');
      toast.success(`#${cleaned} is on the T-Lines board — ${BOARD_STAGE_LABEL[effectiveStage]}`);
      onOpenChange(false);
      onDone?.();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add it to the board'); }
    finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true);
    try {
      const res = await fetch(`/api/board-placements?${new URLSearchParams({ kind, id })}`, { method: 'DELETE' });
      const b = await res.json().catch(() => null);
      if (!res.ok) throw new Error(b?.error ?? 'Could not take it off the board');
      toast.success('Taken off the board — the linked cards show again by themselves');
      onOpenChange(false);
      onDone?.();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not take it off the board'); }
    finally { setBusy(false); }
  }

  const footer = (
    <>
      {placed && <Button variant="outline" className={modalSecondaryButtonClass} disabled={busy} onClick={() => void remove()}>Take off the board</Button>}
      <span className="flex-1" />
      <Button variant="outline" className={modalSecondaryButtonClass} disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button disabled={busy || !info || !cleaned || !effectiveStage} onClick={() => void save()}>
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {placed ? 'Save' : 'Add to the board'}
      </Button>
    </>
  );

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="lg" layerClassName="z-[10010]" title={placed ? 'On the T-Lines board' : 'Add to the T-Lines board'}
        description="One card for this job, in the branch of the deal. What has the same number is ticked for you — those cards leave the board. No name is changed anywhere: the system matches by number."
        footer={footer}>
        {error ? (
          <InlineNotice tone="error">{error}</InlineNotice>
        ) : !info ? (
          <div className="flex items-center gap-2 py-8 text-[13px] text-ui-body"><Loader2 className="size-4 animate-spin" aria-hidden /> Loading…</div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="rounded-[8px] border border-ui-divider px-3 py-2 text-[13px] text-ui-body">
              <div className="font-semibold text-ui-heading">{info.deal.brand || info.deal.title || 'Deal'}</div>
              <div className="text-ui-text-secondary">{info.deal.title} · Project# {info.deal.code || '—'} · {info.deal.region?.replace('TLINES_', '') ?? 'no region'}</div>
            </div>
            {!info.deal.region && <InlineNotice tone="error">The deal has no region. Set it on the deal first: the card goes in that branch’s column.</InlineNotice>}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Job code on the board" variant="form" hint={code && !cleaned ? 'Letters, digits and dashes only' : 'e.g. 12P-R, 12P-W-ST2, 490'}>
                {fid => <Input id={fid} value={code} onChange={e => setCode(e.target.value)} placeholder="12P-W-ST2" aria-invalid={!!code && !cleaned} />}
              </Field>
              <Field label="Stage" variant="form" hint={stage ? undefined : 'Guessed from what is ticked below — change it if needed'}>
                <Select aria-label="Board stage" value={effectiveStage}
                  options={BOARD_STAGES.map(s => ({ value: s, label: BOARD_STAGE_LABEL[s] }))}
                  onValueChange={v => setStage((v as BoardStage) || null)} />
              </Field>
            </div>

            <section className="flex flex-col gap-2">
              <h3 className="m-0 text-[13px] font-semibold text-ui-heading">Trust System projects of this job</h3>
              {info.trustError ? <InlineNotice tone="error">The Trust System couldn’t be read ({info.trustError}).</InlineNotice>
                : !info.trust.length ? <p className="m-0 text-[12px] text-ui-text-secondary">None with #{info.number ?? '—'} — fine for a job Trust Lines doesn’t produce.</p>
                : info.trust.map(t => (
                  <label key={t.projectNo} className="flex items-start gap-2 text-[13px] text-ui-body">
                    <Checkbox checked={trustNos.includes(t.projectNo)} onCheckedChange={() => toggle(trustNos, t.projectNo, setTrustNos)} />
                    <span><b>{t.projectNo}</b> · {t.name}{t.status === 'DONE' ? ' · finished' : ''}{t.address ? ` · ${t.address}` : ''}
                      {t.takenBy && <span className="text-ui-text-secondary"> — already on card {t.takenBy}</span>}</span>
                  </label>
                ))}
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="m-0 text-[13px] font-semibold text-ui-heading">Installation plan rows of this job</h3>
              {!info.installs.length ? <p className="m-0 text-[12px] text-ui-text-secondary">None with #{info.number ?? '—'} yet.</p>
                : info.installs.map(i => (
                  <label key={i.id} className="flex items-start gap-2 text-[13px] text-ui-body">
                    <Checkbox checked={installIds.includes(i.id)} onCheckedChange={() => toggle(installIds, i.id, setInstallIds)} />
                    <span><b>{i.projectNo}</b> · {i.name ?? '—'} · {i.branch ?? '—'} · {i.status ?? 'no status'}{i.plannedStart ? ` · starts ${isoDateToDMY(i.plannedStart)}` : ''}
                      {i.takenBy && <span className="text-ui-text-secondary"> — already on card {i.takenBy}</span>}</span>
                  </label>
                ))}
            </section>

            <Field label="Note (optional)" variant="form">
              {fid => <Input id={fid} value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="Why it is placed by hand" />}
            </Field>
          </div>
        )}
      </ModalContent>
    </Modal>
  );
}
