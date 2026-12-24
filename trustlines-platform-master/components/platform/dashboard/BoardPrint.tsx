'use client';

import * as React from 'react';
import { Download, Eye, Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, ModalContent, ModalTrigger } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { REPORT_FIELDS, type ReportColumn, type ReportFieldKey, type ReportPaper, type ReportStage } from '@/lib/pdf/BoardReportPdf';

// Dashboard → Print: a PROJECTS PROGRESS sheet of the board — its columns side by side, the picked
// stages stacked in each, in the board's colours. Pick the stages and fields, preview (the real
// PDF), download / print. Uses the cards the board shows now: its filters and columns apply.

export interface ReportData { columns: ReportColumn[]; stages: ReportStage[]; subtitle: string }

const DEFAULT_FIELDS: ReportFieldKey[] = ['no', 'title', 'address', 'since', 'install'];
const SAVED_KEY = 'dashboard.printReport.v2';
const PAPERS: { value: ReportPaper; label: string }[] = [
  { value: 'A3-landscape', label: 'A3 landscape' },
  { value: 'A3-portrait', label: 'A3 portrait' },
  { value: 'A4-landscape', label: 'A4 landscape' },
];

const SECTION_LABEL = 'mb-1 text-[12px] font-semibold uppercase tracking-[0.3px] text-ui-text-secondary';
const LINK_BTN = 'cursor-pointer border-0 bg-transparent p-0 text-ui-link hover:underline';

export function BoardPrintButton({ getData, viewLabel }: { getData: () => ReportData; viewLabel: string }) {
  const [open, setOpen] = React.useState(false);
  const [fields, setFields] = React.useState<ReportFieldKey[]>(DEFAULT_FIELDS);
  const [paper, setPaper] = React.useState<ReportPaper>('A3-landscape');
  // Stages left out (by key) — new stages are in by default.
  const [skipped, setSkipped] = React.useState<string[]>([]);
  const [stageList, setStageList] = React.useState<ReportStage[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [url, setUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as { fields?: ReportFieldKey[]; paper?: ReportPaper; skipped?: string[] } | null;
      if (v?.fields?.length) setFields(v.fields.filter(k => REPORT_FIELDS.some(f => f.key === k)));
      if (v?.paper && PAPERS.some(p => p.value === v.paper)) setPaper(v.paper);
      if (Array.isArray(v?.skipped)) setSkipped(v.skipped);
    } catch { /* storage blocked */ }
  }, []);
  // A changed choice makes the preview stale.
  React.useEffect(() => { setUrl(u => { if (u) URL.revokeObjectURL(u); return null; }); }, [fields, paper, skipped]);
  React.useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const onOpen = (o: boolean) => {
    setOpen(o);
    if (o) setStageList(getData().stages);
  };
  const toggleField = (k: ReportFieldKey) => setFields(f => (f.includes(k) ? f.filter(x => x !== k) : REPORT_FIELDS.map(x => x.key).filter(x => x === k || f.includes(x))));
  const toggleStage = (k: string) => setSkipped(sk => (sk.includes(k) ? sk.filter(x => x !== k) : [...sk, k]));

  async function build(): Promise<string | null> {
    if (!fields.length) { toast.error('Pick at least one field'); return null; }
    const data = getData();
    const stages = data.stages.filter(st => !skipped.includes(st.key));
    if (!stages.length) { toast.error('Pick at least one stage'); return null; }
    setBusy(true);
    try {
      try { localStorage.setItem(SAVED_KEY, JSON.stringify({ fields, paper, skipped })); } catch { /* ignore */ }
      // The PDF library loads only when a report is made.
      const [{ pdf }, { BoardReportPdf }] = await Promise.all([import('@react-pdf/renderer'), import('@/lib/pdf/BoardReportPdf')]);
      const printedAt = new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
      const blob = await pdf(
        <BoardReportPdf title="PROJECTS PROGRESS" subtitle={`${viewLabel} · ${data.subtitle}`} printedAt={printedAt}
          fields={fields} paper={paper} stages={stages} columns={data.columns} />,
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
    a.download = `Projects progress ${new Date().toISOString().slice(0, 10)}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  return (
    <Modal open={open} onOpenChange={onOpen}>
      <ModalTrigger render={(
        <button type="button" className="flex h-9 cursor-pointer items-center gap-1.5 rounded-[6px] border border-solid border-ui-input-border bg-ui-input-bg px-3 text-[13px] font-medium text-[var(--color-secondary-700)] hover:bg-ui-hover-bg dark:text-ui-heading" />
      )}>
        <Printer size={14} aria-hidden /> Print
      </ModalTrigger>
      <ModalContent size="xl" className="h-[min(900px,calc(100dvh-3rem))] max-w-[1280px]!" title="Print the board"
        description="A PROJECTS PROGRESS sheet: the board's columns side by side, the stages you pick in each. The board's filters and columns apply."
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
          <div className="flex w-[250px] shrink-0 flex-col gap-4 overflow-y-auto pr-1">
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className={SECTION_LABEL}>Stages</legend>
              {stageList.map(st => (
                <label key={st.key} className="flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                  <Checkbox checked={!skipped.includes(st.key)} onCheckedChange={() => toggleStage(st.key)} />
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: st.fg }} aria-hidden />
                  {st.label}
                </label>
              ))}
              <span className="mt-1 flex gap-3 text-[12px]">
                <button type="button" className={LINK_BTN} onClick={() => setSkipped([])}>All</button>
                <button type="button" className={LINK_BTN} onClick={() => setSkipped(stageList.map(st => st.key))}>None</button>
              </span>
            </fieldset>
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className={SECTION_LABEL}>In each row</legend>
              {REPORT_FIELDS.map(f => (
                <label key={f.key} className="flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                  <Checkbox checked={fields.includes(f.key)} onCheckedChange={() => toggleField(f.key)} />
                  {f.key === 'no' ? 'Project number' : f.key === 'branch' ? 'Branch' : f.key === 'install' ? 'Install date' : f.key === 'statuses' ? 'Status by type' : f.label}
                </label>
              ))}
              <span className="mt-1 flex gap-3 text-[12px]">
                <button type="button" className={LINK_BTN} onClick={() => setFields(DEFAULT_FIELDS)}>Default</button>
                <button type="button" className={LINK_BTN} onClick={() => setFields(REPORT_FIELDS.map(f => f.key))}>All</button>
              </span>
              <span className="text-[11px] text-ui-text-secondary">Columns sit side by side — fewer fields read better.</span>
            </fieldset>
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className={SECTION_LABEL}>Paper</legend>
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
              <p className="m-0 max-w-[320px] text-center text-[13px] text-ui-text-secondary">Press Preview to see the sheet here. The viewer’s own print button prints it; Download PDF saves it.</p>
            )}
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
}
