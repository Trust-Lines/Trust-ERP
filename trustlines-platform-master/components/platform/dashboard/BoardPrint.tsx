'use client';

import * as React from 'react';
import { Download, Eye, Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, ModalContent, ModalTrigger } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { REPORT_FIELDS, type ReportFieldKey, type ReportGroup, type ReportPaper } from '@/lib/pdf/BoardReportPdf';

// Dashboard → Print: pick what goes in the report, preview it (the real PDF), then download it /
// print it. A3 landscape by default so a whole board fits a sheet. Built from the cards the board
// shows now — its filters, columns and hidden stages apply.

export interface ReportData { groups: ReportGroup[]; byStage: ReportGroup[]; subtitle: string }

const DEFAULT_FIELDS: ReportFieldKey[] = ['no', 'title', 'address', 'types', 'branch', 'stage', 'since', 'install', 'trustPm', 'tlinesPm', 'statuses'];
const FIELDS_KEY = 'dashboard.printFields.v1';
const PAPERS: { value: ReportPaper; label: string }[] = [
  { value: 'A3-landscape', label: 'A3 landscape' },
  { value: 'A3-portrait', label: 'A3 portrait' },
  { value: 'A4-landscape', label: 'A4 landscape' },
];

export function BoardPrintButton({ getData, viewLabel }: { getData: () => ReportData; viewLabel: string }) {
  const [open, setOpen] = React.useState(false);
  const [fields, setFields] = React.useState<ReportFieldKey[]>(DEFAULT_FIELDS);
  const [paper, setPaper] = React.useState<ReportPaper>('A3-landscape');
  const [grouping, setGrouping] = React.useState<'columns' | 'stages'>('columns');
  const [busy, setBusy] = React.useState(false);
  const [url, setUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(FIELDS_KEY) ?? 'null') as { fields?: ReportFieldKey[]; paper?: ReportPaper; grouping?: 'columns' | 'stages' } | null;
      if (v?.fields?.length) setFields(v.fields.filter(k => REPORT_FIELDS.some(f => f.key === k)));
      if (v?.paper && PAPERS.some(p => p.value === v.paper)) setPaper(v.paper);
      if (v?.grouping === 'stages' || v?.grouping === 'columns') setGrouping(v.grouping);
    } catch { /* storage blocked */ }
  }, []);
  // A changed choice makes the preview stale.
  React.useEffect(() => { setUrl(u => { if (u) URL.revokeObjectURL(u); return null; }); }, [fields, paper, grouping]);
  React.useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const toggle = (k: ReportFieldKey) => setFields(f => (f.includes(k) ? f.filter(x => x !== k) : REPORT_FIELDS.map(x => x.key).filter(x => x === k || f.includes(x))));

  async function build(): Promise<string | null> {
    if (!fields.length) { toast.error('Pick at least one thing to print'); return null; }
    setBusy(true);
    try {
      try { localStorage.setItem(FIELDS_KEY, JSON.stringify({ fields, paper, grouping })); } catch { /* ignore */ }
      const data = getData();
      // The PDF library loads only when a report is made.
      const [{ pdf }, { BoardReportPdf }] = await Promise.all([import('@react-pdf/renderer'), import('@/lib/pdf/BoardReportPdf')]);
      const printedAt = new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
      const blob = await pdf(
        <BoardReportPdf title={`Dashboard report · ${viewLabel}`} subtitle={data.subtitle} printedAt={printedAt}
          fields={fields} paper={paper} groups={grouping === 'stages' ? data.byStage : data.groups} />,
      ).toBlob();
      const next = URL.createObjectURL(blob);
      setUrl(old => { if (old) URL.revokeObjectURL(old); return next; });
      return next;
    } catch (e) {
      console.error('[board print]', e);
      toast.error('Could not make the report');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    const link = url ?? await build();
    if (!link) return;
    const a = document.createElement('a');
    a.href = link;
    a.download = `Dashboard report ${new Date().toISOString().slice(0, 10)}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  return (
    <Modal open={open} onOpenChange={setOpen}>
      <ModalTrigger render={(
        <button type="button" className="flex h-9 cursor-pointer items-center gap-1.5 rounded-[6px] border border-solid border-ui-input-border bg-ui-input-bg px-3 text-[13px] font-medium text-[var(--color-secondary-700)] hover:bg-ui-hover-bg dark:text-ui-heading" />
      )}>
        <Printer size={14} aria-hidden /> Print
      </ModalTrigger>
      <ModalContent size="xl" className="h-[min(900px,calc(100dvh-3rem))]" title="Print the board"
        description="The cards the board shows now — its filters, columns and hidden stages apply. Pick what goes in, preview, then download the PDF and print it."
        footer={(
          <>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => void build()}>
              {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Eye size={14} aria-hidden />} Preview
            </Button>
            <Button type="button" disabled={busy} onClick={() => void download()}>
              <Download size={14} aria-hidden /> Download PDF
            </Button>
          </>
        )}>
        <div className="flex h-full min-h-0 gap-5">
          <div className="flex w-[240px] shrink-0 flex-col gap-4 overflow-y-auto">
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1 text-[12px] font-semibold uppercase tracking-[0.3px] text-ui-text-secondary">In the report</legend>
              {REPORT_FIELDS.map(f => (
                <label key={f.key} className="flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                  <Checkbox checked={fields.includes(f.key)} onCheckedChange={() => toggle(f.key)} />
                  {f.key === 'no' ? 'Project number' : f.label}
                </label>
              ))}
              <span className="mt-1 flex gap-3 text-[12px]">
                <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-ui-link hover:underline" onClick={() => setFields(REPORT_FIELDS.map(f => f.key))}>All</button>
                <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-ui-link hover:underline" onClick={() => setFields(DEFAULT_FIELDS)}>Default</button>
              </span>
            </fieldset>
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1 text-[12px] font-semibold uppercase tracking-[0.3px] text-ui-text-secondary">Grouped by</legend>
              {([['columns', `Board columns (${viewLabel})`], ['stages', 'Stages']] as const).map(([v, l]) => (
                <label key={v} className="flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                  <input type="radio" name="board-print-grouping" checked={grouping === v} onChange={() => setGrouping(v)} /> {l}
                </label>
              ))}
            </fieldset>
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1 text-[12px] font-semibold uppercase tracking-[0.3px] text-ui-text-secondary">Paper</legend>
              {PAPERS.map(p => (
                <label key={p.value} className="flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                  <input type="radio" name="board-print-paper" checked={paper === p.value} onChange={() => setPaper(p.value)} /> {p.label}
                </label>
              ))}
            </fieldset>
          </div>
          <div className="flex min-h-[420px] min-w-0 flex-1 items-center justify-center overflow-hidden rounded-[8px] border border-solid border-ui-divider bg-ui-surface">
            {busy ? (
              <p className="m-0 flex items-center gap-2 text-[13px] text-ui-text-secondary"><Loader2 size={14} className="animate-spin" aria-hidden /> Making the report…</p>
            ) : url ? (
              // The browser's PDF viewer: its print button prints it as it is.
              <iframe title="Report preview" src={url} className="size-full border-0" />
            ) : (
              <p className="m-0 max-w-[320px] text-center text-[13px] text-ui-text-secondary">Press Preview to see the report here. The viewer’s own print button prints it; Download PDF saves it.</p>
            )}
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
}
