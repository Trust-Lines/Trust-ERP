'use client';

// Design → Products: CONCEPT PREVIEW (Figma "Item List" 1298:1446 / 1298:859, "New Product" 1298:2035 /
// 1298:2271 / 1298:2514, "Estimator" 1298:3699 / 1298:4197). Nothing here reads or saves data: the
// screens are for agreeing the idea before the real catalogue is built (memory: products-page-plan).
// Built only from the T-ERP design system parts (Button, Select, Modal, Tabs, Checkbox, tokens).

import { useMemo, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, CircleCheck, CircleX, CloudUpload, EllipsisVertical, FileSpreadsheet,
  FileText, ListFilter, Palette, Pencil, Plus, Save, Search, Trash2, Upload, Wallet, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { InlineNotice } from '@/components/ui/inline-notice';
import { Modal, ModalContent } from '@/components/ui/modal';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { PageHeading } from '@/components/platform/shared/PageHeading';
import { FIELD, HEADING } from '@/components/platform/shared/panelStyles';
import { cn } from '@/lib/utils';

type Screen = 'list' | 'new' | 'estimator';

const CARD = 'rounded-[8px] border border-ui-divider bg-ui-surface-elevated';
const LABEL = 'text-[12px] font-medium text-ui-body';
const MUTED = 'text-ui-text-secondary';

// Main categories ("collections") from the products plan; each will carry its own percentage.
const PRIMARY = ['Millwork', 'Shelving', 'Image', 'Ceiling', 'Decoration'];
const SECONDARY: Record<string, string[]> = {
  Millwork: ['Sitting area', 'Counters', 'Cabinets', 'Wall panels', 'Doors'],
  Shelving: ['Wall shelving', 'Gondola', 'Display tables'],
  Image: ['Light boxes', 'Printed panels', 'Signage'],
  Ceiling: ['Baffles', 'Panels', 'Lighting rafts'],
  Decoration: ['Planters', 'Props', 'Mirrors'],
};
const STYLES = ['Industrial', 'Modern', 'Classic', 'Minimal'];
const LINES = ['Retail', 'Hospitality', 'Office'];

// Sample cards: clearly labelled as samples, the same picture for every card (as in the Figma).
const SAMPLE = Array.from({ length: 15 }, (_, i) => ({
  id: i + 1, name: `Sample item ${i + 1}`, description: 'Short description',
  primary: PRIMARY[i % PRIMARY.length], type: SECONDARY[PRIMARY[i % PRIMARY.length]][0], margin: 60,
}));

const FILE_ICONS = [
  { src: '/design-concept/icon-sketchup.svg', label: 'SketchUp file' },
  { src: '/design-concept/icon-autocad.svg', label: 'AutoCAD file' },
  { src: '/design-concept/icon-3dsmax.svg', label: '3ds Max file' },
];

export function ProductsConcept() {
  const [screen, setScreen] = useState<Screen>('list');
  return (
    <div className="flex w-full flex-col gap-6 pb-12">
      <InlineNotice tone="info">
        Concept preview from the Figma file. Nothing on this page is saved and the cards are samples; it is here so we can agree the screens before the real Products catalogue is built.
      </InlineNotice>
      <div role="tablist" aria-label="Concept screens" className="flex flex-wrap gap-2">
        {([['list', 'Item List'], ['new', 'New Product'], ['estimator', 'Estimator']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={screen === k} onClick={() => setScreen(k)}
            className={cn('h-9 rounded-[6px] border px-3 text-[13px] font-medium transition-colors',
              screen === k ? 'border-primary-700 bg-primary-700 text-primary-50 dark:border-primary-50 dark:bg-primary-50 dark:text-primary-950'
                : 'border-ui-divider bg-ui-surface-elevated text-ui-body hover:bg-ui-hover-bg')}>
            {l}
          </button>
        ))}
      </div>
      {screen === 'list' && <ItemList onNew={() => setScreen('new')} onOpen={() => setScreen('estimator')} />}
      {screen === 'new' && <NewProduct onDone={() => setScreen('list')} />}
      {screen === 'estimator' && <Estimator />}
    </div>
  );
}

/* ───────────────────────── Item List (1298:1446 + filter panel 1298:859) ───────────────────────── */

function ItemList({ onNew, onOpen }: { onNew: () => void; onOpen: () => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<null | 'primary' | 'secondary' | 'style' | 'line'>(null);
  const [primary, setPrimary] = useState<string | null>(null);
  const [secondary, setSecondary] = useState<string | null>(null);
  const [style, setStyle] = useState<string | null>(null);
  const [line, setLine] = useState<string | null>(null);

  const cards = useMemo(() => SAMPLE.filter(c => (!primary || c.primary === primary) && (!secondary || c.type === secondary)
    && (!q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()))), [q, primary, secondary]);

  const filters = [
    { key: 'primary' as const, label: 'Primary', value: primary },
    { key: 'secondary' as const, label: 'Secondary', value: secondary },
    { key: 'style' as const, label: 'Style', value: style },
    { key: 'line' as const, label: 'Line', value: line },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeading trail={[{ label: 'Design', href: '/design' }, { label: 'Item List' }]} title="Item List"
        subtitle="Every product we make: one card per product, used by the estimate, the item list, the PO and the PF."
        actions={<Button variant="accent" size="md" onClick={onNew}><Plus /> Add Product</Button>} />

      <div className="relative w-[285px] max-w-full">
        <Search size={16} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ui-text-secondary" />
        <input type="search" aria-label="Search items" placeholder="Search items or projects…" value={q} onChange={e => setQ(e.target.value)}
          className={cn(FIELD, 'h-9 pl-[34px]')} />
      </div>

      <div className="relative">
        <div className="grid grid-cols-[repeat(4,minmax(0,1fr))_auto] gap-2.5">
          {filters.map(f => (
            <button key={f.key} type="button" aria-expanded={open === f.key} onClick={() => setOpen(o => (o === f.key ? null : f.key))}
              className={cn('flex h-[43px] items-center justify-between rounded-[6px] border px-3 text-left text-[14px] font-medium transition-colors',
                open === f.key ? 'rounded-b-none border-transparent bg-ui-selected-bg text-ui-heading' : 'border-ui-input-border bg-ui-input-bg text-ui-heading hover:bg-ui-hover-bg')}>
              <span>{f.label}{f.value && <span className={cn('ml-2 font-normal', MUTED)}>· {f.value}</span>}</span>
              {f.value && <X size={14} aria-label={`Clear ${f.label}`} onClick={e => { e.stopPropagation(); ({ primary: () => { setPrimary(null); setSecondary(null); }, secondary: () => setSecondary(null), style: () => setStyle(null), line: () => setLine(null) })[f.key](); }} />}
            </button>
          ))}
          <button type="button" aria-label="Add a filter" className="grid size-[43px] place-items-center rounded-[6px] border border-dashed border-ui-input-border text-ui-body hover:bg-ui-hover-bg"><Plus size={16} /></button>
        </div>

        {open && (
          <div className="absolute inset-x-0 top-[43px] z-20 rounded-b-[8px] rounded-tr-[8px] bg-ui-selected-bg p-5 shadow-04">
            {open === 'primary' && (
              <div className="flex flex-wrap items-start gap-10">
                {PRIMARY.map(p => (
                  <div key={p} className="flex min-w-[140px] flex-col gap-2">
                    <button type="button" onClick={() => { setPrimary(p); setSecondary(null); }}
                      className={cn('text-left text-[15px] font-semibold', HEADING, primary === p && 'underline underline-offset-4')}>{p}</button>
                    <ul className="m-0 flex list-disc flex-col gap-1.5 pl-4 text-[12px] text-ui-body">
                      {SECONDARY[p].map(s => (
                        <li key={s}><button type="button" className="text-left hover:underline" onClick={() => { setPrimary(p); setSecondary(s); setOpen(null); }}>{s}</button></li>
                      ))}
                    </ul>
                  </div>
                ))}
                <button type="button" aria-label="Add a main category" className="grid h-[110px] w-9 place-items-center rounded-[6px] border border-dashed border-ui-text-secondary text-ui-body"><Plus size={14} /></button>
              </div>
            )}
            {open !== 'primary' && (
              <div className="flex flex-wrap gap-2">
                {(open === 'secondary' ? (primary ? SECONDARY[primary] : Object.values(SECONDARY).flat()) : open === 'style' ? STYLES : LINES).map(v => (
                  <button key={v} type="button" onClick={() => { ({ secondary: setSecondary, style: setStyle, line: setLine })[open](v); setOpen(null); }}
                    className="h-8 rounded-[6px] border border-ui-divider bg-ui-surface-elevated px-3 text-[13px] text-ui-body hover:bg-ui-hover-bg">{v}</button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {cards.length === 0 ? (
        <p className={cn('m-0 text-[13px]', MUTED)}>No sample item matches these filters.</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
          {cards.map(c => (
            <button key={c.id} type="button" onClick={onOpen} className={cn(CARD, 'flex flex-col overflow-hidden text-left transition-shadow hover:shadow-02 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ui-focus-ring')}>
              <div className="relative h-[213px] w-full p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/design-concept/product-sample.png" alt="" className="size-full rounded-[4px] bg-white object-contain" />
                <div className="absolute left-[18px] top-[17px] flex gap-[17px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {FILE_ICONS.map(f => <img key={f.src} src={f.src} alt={f.label} width={32} height={32} />)}
                </div>
              </div>
              <div className="flex flex-col gap-3 px-4 pb-[18px] pt-0.5">
                <div>
                  <p className={cn('m-0 text-[20px] font-semibold leading-normal', HEADING)}>{c.name}</p>
                  <p className={cn('m-0 text-[16px] tracking-[0.03em]', MUTED)}>{c.description}</p>
                </div>
                <div className="border-t border-ui-divider" />
                <div className={cn('flex items-center gap-5 text-[14px] font-medium', HEADING)}>
                  <span className="flex items-center gap-[7px]"><Palette size={16} aria-hidden />{c.type}</span>
                  <span aria-hidden className="h-[30px] w-px bg-ui-divider" />
                  <span className="flex items-center gap-[7px]" title="Percentage on the production price"><Wallet size={16} aria-hidden />{c.margin}%</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── New Product wizard (1298:2035 / 2271 / 2514) ───────────────────────── */

const STEPS = [
  { title: 'Product ID', hint: 'Name, filters, description…' },
  { title: 'Technical Details', hint: 'Dimensions, colours, options…' },
  { title: 'Files', hint: '3D, CAD, photos…' },
];

function NewProduct({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ primary: 'Millwork', secondary: 'Sitting area', style: 'Industrial', priority: '3', name: '', margin: '60', description: '', d: '100', w: '100', h: '100' });
  const [colors, setColors] = useState<{ name: string; on: boolean }[]>([{ name: 'Walnut', on: true }, { name: 'Oak', on: false }, { name: 'Black', on: false }, { name: 'White', on: false }]);
  const [options, setOptions] = useState<string[]>(['LED strip', 'Lockable drawer', 'Glass top']);
  const set = (k: keyof typeof form) => (v: string | null) => setForm(f => ({ ...f, [k]: v ?? '' }));
  const dims = form.d && form.w && form.h ? `D${form.d} x W${form.w} x H${form.h}` : '—';

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={cn('m-0 text-[28px] font-semibold', HEADING)}>New Product</h1>
        <div className="flex gap-2">
          <Button variant="ghost-destructive" size="md" onClick={onDone}><Trash2 /> Delete</Button>
          <Button size="md" onClick={step === 2 ? onDone : undefined}><Save /> {step === 2 ? 'Save Product' : 'Save as Draft'}</Button>
        </div>
      </div>

      <ol className="m-0 grid list-none grid-cols-3 gap-2 p-0">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <button type="button" onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined}
              className={cn('flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-left', i === step ? 'bg-ui-selected-bg' : 'bg-ui-surface')}>
              <span className={cn('grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold',
                i < step ? 'bg-primary-700 text-primary-50' : i === step ? 'bg-primary-700 text-primary-50' : 'bg-ui-surface-elevated text-ui-body')}>
                {i < step ? <Check size={12} /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className={cn('block text-[12px] font-medium', HEADING)}>{s.title}</span>
                <span className={cn('block truncate text-[11px]', MUTED)}>{s.hint}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <section className={cn(CARD, 'flex flex-col gap-5 p-4')}>
          <h2 className={cn('m-0 text-[18px] font-semibold', HEADING)}>{STEPS[step].title}</h2>

          {step === 0 && (
            <>
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Primary filter"><Select aria-label="Primary filter" className="h-10" value={form.primary} onValueChange={v => { set('primary')(v); set('secondary')(SECONDARY[v ?? 'Millwork']?.[0] ?? ''); }} options={PRIMARY.map(p => ({ value: p, label: p }))} /></Field>
                <Field label="Secondary filter"><Select aria-label="Secondary filter" className="h-10" value={form.secondary} onValueChange={set('secondary')} options={(SECONDARY[form.primary] ?? []).map(p => ({ value: p, label: p }))} /></Field>
                <Field label="Style"><Select aria-label="Style" className="h-10" value={form.style} onValueChange={set('style')} options={STYLES.map(p => ({ value: p, label: p }))} /></Field>
                <Field label="Priority"><Select aria-label="Priority" className="h-10" value={form.priority} onValueChange={set('priority')} options={['1', '2', '3', '4', '5'].map(p => ({ value: p, label: p }))} /></Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
                <div className="flex flex-col gap-1.5">
                  <span className={LABEL}>Product photo</span>
                  <div className={cn(CARD, 'relative h-[160px] overflow-hidden p-1.5')}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/design-concept/product-sample.png" alt="Product photo" className="size-full rounded-[4px] bg-white object-contain" />
                    <Button size="icon-sm" aria-label="Change photo" className="absolute right-2 top-2"><Pencil /></Button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[0, 1, 2].map(i => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={i} src="/design-concept/product-sample.png" alt="" className={cn(CARD, 'h-[48px] w-full bg-white object-contain p-0.5')} />
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-3">
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_90px]">
                    <Field label="Product name"><input className={FIELD} placeholder="#ProductName123" value={form.name} onChange={e => set('name')(e.target.value)} /></Field>
                    <Field label="Margin"><div className="relative"><input className={cn(FIELD, 'pr-7')} inputMode="decimal" value={form.margin} onChange={e => set('margin')(e.target.value.replace(/[^\d.]/g, ''))} /><span className={cn('absolute right-3 top-1/2 -translate-y-1/2 text-[13px]', MUTED)}>%</span></div></Field>
                  </div>
                  <Field label="Description"><textarea className={cn(FIELD, 'h-[150px] resize-none py-2')} placeholder="Type here…" value={form.description} onChange={e => set('description')(e.target.value)} /></Field>
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                {(['d', 'w', 'h'] as const).map(k => (
                  <Field key={k} label={{ d: 'Depth', w: 'Width', h: 'Height' }[k]}>
                    <div className="relative"><input className={cn(FIELD, 'pr-9')} inputMode="numeric" value={form[k]} onChange={e => set(k)(e.target.value.replace(/\D/g, ''))} /><span className={cn('absolute right-3 top-1/2 -translate-y-1/2 text-[13px]', MUTED)}>cm</span></div>
                  </Field>
                ))}
              </div>
              <AddNew label="Add a measurement…" />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <span className={cn(LABEL, 'flex items-center gap-1.5')}>Colour <Pencil size={12} aria-hidden /></span>
                  <div className={cn(CARD, 'grid grid-cols-2 gap-1.5 p-1.5')}>
                    <AddNew label="Add new…" compact onAdd={() => setColors(c => [...c, { name: `Colour ${c.length + 1}`, on: false }])} />
                    {colors.map((c, i) => (
                      <label key={i} className={cn('flex h-9 cursor-pointer items-center gap-2 rounded-[4px] border px-2 text-[12px]', c.on ? 'border-transparent bg-ui-selected-bg text-ui-heading' : 'border-ui-divider text-ui-body')}>
                        <Checkbox checked={c.on} onCheckedChange={v => setColors(cs => cs.map((x, j) => (j === i ? { ...x, on: !!v } : x)))} />{c.name}
                      </label>
                    ))}
                  </div>
                  <p className={cn('m-0 text-[11px]', MUTED)}>Same price → a colour on this card. Different price → its own product card.</p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className={cn(LABEL, 'flex items-center gap-1.5')}>Options <Pencil size={12} aria-hidden /></span>
                  <div className={cn(CARD, 'flex flex-col gap-1.5 p-1.5')}>
                    <AddNew label="Add new…" compact onAdd={() => setOptions(o => [...o, `Option ${o.length + 1}`])} />
                    {options.map((o, i) => (
                      <div key={i} className="flex h-9 items-center justify-between rounded-[4px] border border-ui-divider px-2 text-[12px] text-ui-body">
                        {o}<Button variant="ghost" size="icon-xs" aria-label={`Remove ${o}`} onClick={() => setOptions(os => os.filter((_, j) => j !== i))}><X /></Button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {step === 2 && <FilesStep />}

          <div className="mt-auto flex justify-between gap-2 pt-2">
            {step > 0 ? <Button variant="outline" size="md" onClick={() => setStep(s => s - 1)}><ArrowLeft /> Back</Button> : <span />}
            {step < 2 ? <Button size="md" onClick={() => setStep(s => s + 1)}>Next <ArrowRight /></Button> : <Button size="md" onClick={onDone}><Save /> Save Product</Button>}
          </div>
        </section>

        <aside className="flex h-fit flex-col gap-3 rounded-[8px] border border-ui-divider bg-ui-surface p-4">
          <div>
            <h2 className={cn('m-0 text-[18px] font-semibold', HEADING)}>Product Preview</h2>
            <span className="mt-1 inline-block rounded-[4px] bg-primary-700 px-2 py-0.5 text-[11px] font-medium text-primary-50 dark:bg-primary-50 dark:text-primary-950">{form.name || '#ProductName123'}</span>
          </div>
          {[
            ['Category', `${form.primary} · ${form.secondary}`],
            ['Short description', form.description.trim() ? form.description.trim().slice(0, 80) : '—'],
            ['Margin', form.margin ? `${form.margin}%` : '—'],
            ['Dimensions', step >= 1 ? dims : '—'],
            ['Colours', step >= 1 ? colors.filter(c => c.on).map(c => c.name).join(', ') || '—' : '—'],
            ['Options', step >= 1 ? `${options.length} options` : '—'],
            ['Files', step >= 2 ? '3 files' : '—'],
          ].map(([k, v]) => (
            <div key={k}>
              <p className={cn('m-0 text-[11px]', MUTED)}>{k}</p>
              <p className={cn('m-0 text-[13px] font-medium', HEADING)}>{v}</p>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1.5"><span className={LABEL}>{label}</span>{children}</label>;
}

function AddNew({ label, compact, onAdd }: { label: string; compact?: boolean; onAdd?: () => void }) {
  return (
    <button type="button" onClick={onAdd}
      className={cn('flex items-center gap-2 rounded-[4px] border border-dashed border-ui-input-border px-2 text-[12px] text-ui-text-secondary hover:bg-ui-hover-bg', compact ? 'h-9' : 'h-11')}>
      {label} <Pencil size={12} aria-hidden />
    </button>
  );
}

function FilesStep() {
  const rows = [
    { name: 'proposal-v3.3ds', meta: '1.6 MB of 2.4 MB · about 4 seconds left', state: 'uploading' as const, pct: 68 },
    { name: 'scope-of-work.skp', meta: '842 KB · uploaded just now', state: 'done' as const, pct: 100 },
    { name: 'brand-assets.skp', meta: '31 MB · exceeds the 25 MB limit', state: 'error' as const, pct: 0 },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[8px] bg-ui-surface p-4">
        <div className="flex flex-col items-center gap-2 rounded-[6px] border border-dashed border-ui-input-border px-4 py-8 text-center">
          <CloudUpload size={22} aria-hidden className="text-ui-body" />
          <p className={cn('m-0 text-[13px] font-medium', HEADING)}>Drag files here to upload</p>
          <Button size="sm"><Upload /> Browse files</Button>
          <p className={cn('m-0 text-[11px]', MUTED)}>Files go to the product&apos;s Dropbox folder. SKP / DWG / 3DS can be downloaded later.</p>
        </div>
      </div>
      <div className={cn(CARD, 'flex flex-col p-3')}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
          <span className={cn('text-[12px] font-medium', HEADING)}>Uploads · 3 files</span>
          <div className="flex gap-1.5">{['CAD', 'SketchUp', '3DS Max'].map(t => <span key={t} className="rounded-[4px] bg-ui-selected-bg px-2.5 py-1 text-[11px] font-medium text-ui-heading">{t}</span>)}</div>
        </div>
        {rows.map(r => (
          <div key={r.name} className="flex flex-col gap-2 border-t border-ui-divider py-3 first:border-t-0">
            <div className="flex items-start gap-2.5">
              {r.state === 'error' ? <CircleX size={16} aria-hidden className="mt-0.5 text-error-normal" /> : <FileText size={16} aria-hidden className="mt-0.5 text-ui-body" />}
              <div className="min-w-0 flex-1">
                <p className={cn('m-0 text-[12px] font-medium', HEADING)}>{r.name}</p>
                <p className={cn('m-0 text-[11px]', r.state === 'error' ? 'text-error-normal' : MUTED)}>{r.meta}</p>
              </div>
              {r.state === 'uploading' && <Button variant="ghost" size="icon-xs" aria-label={`Cancel ${r.name}`}><X /></Button>}
              {r.state === 'done' && <span className="inline-flex items-center gap-1 rounded-full bg-success-light px-2 py-0.5 text-[11px] font-medium text-success-dark"><CircleCheck size={12} aria-hidden /> Complete</span>}
              {r.state === 'error' && <Button variant="outline-destructive" size="xs">Remove</Button>}
            </div>
            {r.state === 'uploading' && (
              <>
                <div className="h-1.5 overflow-hidden rounded-full bg-ui-surface" role="progressbar" aria-valuenow={r.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Uploading ${r.name}`}>
                  <div className="h-full rounded-full bg-primary-700 dark:bg-primary-100" style={{ width: `${r.pct}%` }} />
                </div>
                <p className={cn('m-0 text-[11px]', MUTED)}>Uploading · {r.pct}%</p>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── Estimator (1298:3699 + resolve dialog 1298:4197) ───────────────────────── */

const UPLOAD_GROUPS = [
  { code: 'FC-48/F12', items: 15, unknown: false },
  { code: 'Unknown item', items: 1, unknown: true },
  { code: 'FC-48/B20', items: 12, unknown: false },
  { code: 'FA-40', items: 3, unknown: false },
  { code: 'FA-20', items: 1, unknown: false },
];

function Estimator() {
  const [selected, setSelected] = useState('FC-48/F12');
  const [resolving, setResolving] = useState(false);
  const [resolved, setResolved] = useState(false);
  const groups = resolved ? UPLOAD_GROUPS.filter(g => !g.unknown) : UPLOAD_GROUPS;

  return (
    <div className="flex flex-col gap-5">
      <PageHeading trail={[{ label: 'Design', href: '/design' }, { label: 'Item List' }, { label: 'Sample project' }]} title="Estimator"
        titleAdornment={<span className="rounded-[6px] bg-primary-700 px-3 py-1 text-[16px] font-semibold text-primary-50 dark:bg-primary-50 dark:text-primary-950">#000</span>}
        subtitle="Upload the SketchUp item list (xlsx): every line is matched to a product card, unknown lines are resolved, then V1 of the estimate is created." />

      <Tabs defaultValue="estimate">
        <TabsList aria-label="Document">
          <TabsTrigger value="estimate">Estimate</TabsTrigger>
          <TabsTrigger value="po">PO</TabsTrigger>
          <TabsTrigger value="pf">PF</TabsTrigger>
        </TabsList>
        <TabsContent value="estimate">
          <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
            <section className={cn(CARD, 'flex min-h-[520px] flex-col gap-3 p-3')}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className={cn('m-0 text-[18px] font-semibold', HEADING)}>Uploads · 1 file</h2>
                  <p className={cn('m-0 text-[11px]', MUTED)}>{groups.reduce((s, g) => s + g.items, 0)} items · sample-sketchup-items.xlsx</p>
                </div>
                <div className="flex gap-1.5">
                  <Button variant="outline" size="xs"><ListFilter /> Filters</Button>
                  <Button size="xs"><FileSpreadsheet /> Upload xlsx file</Button>
                </div>
              </div>
              <ul className="m-0 flex list-none flex-col p-0">
                {groups.map(g => (
                  <li key={g.code} className="border-t border-ui-divider first:border-t-0">
                    <div role="button" tabIndex={0} onClick={() => !g.unknown && setSelected(g.code)} onKeyDown={e => { if (e.key === 'Enter' && !g.unknown) setSelected(g.code); }}
                      className={cn('my-1.5 flex items-center gap-2.5 rounded-[6px] px-2 py-2.5', !g.unknown && 'cursor-pointer hover:bg-ui-hover-bg', selected === g.code && 'bg-ui-selected-bg hover:bg-ui-selected-bg')}>
                      {g.unknown ? <CircleX size={16} aria-hidden className="text-error-normal" /> : <FileSpreadsheet size={16} aria-hidden className="text-ui-body" />}
                      <div className="min-w-0 flex-1">
                        <p className={cn('m-0 text-[12px] font-medium', g.unknown ? 'text-error-normal' : HEADING)}>{g.code}</p>
                        <p className={cn('m-0 text-[11px]', g.unknown ? 'text-error-normal' : MUTED)}>{g.items} {g.items === 1 ? 'item' : 'items'}</p>
                      </div>
                      {g.unknown
                        ? <Button variant="outline-destructive" size="xs" onClick={e => { e.stopPropagation(); setResolving(true); }}>Resolve</Button>
                        : <Button variant="ghost" size="icon-xs" aria-label={`More for ${g.code}`}><EllipsisVertical /></Button>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <section className={cn(CARD, 'flex min-h-[520px] flex-col gap-3 p-3')}>
              <div className="flex items-center justify-between gap-2">
                <h2 className={cn('m-0 text-[18px] font-semibold', HEADING)}>Preview</h2>
                <Button size="sm" disabled={!resolved} title={resolved ? undefined : 'Resolve the unknown item first'}>Create V1</Button>
              </div>
              <div className="grid flex-1 place-items-center rounded-[6px] bg-ui-selected-bg p-6 text-center">
                <p className={cn('m-0 max-w-[360px] text-[13px]', MUTED)}>
                  The estimate for <span className="font-medium text-ui-heading">{selected}</span> shows here: each line with its product card, quantity, colour, options and sale price.
                </p>
              </div>
            </section>
          </div>
        </TabsContent>
        <TabsContent value="po"><Placeholder text="After the contract: the PO is made from the same lines, no retyping." /></TabsContent>
        <TabsContent value="pf"><Placeholder text="After the contract: the PF is made from the same lines with the production prices (hidden from T-Lines)." /></TabsContent>
      </Tabs>

      <Modal open={resolving} onOpenChange={setResolving}>
        <ModalContent size="sm" title="Resolve 1 item" description="“Unknown item”">
          <p className={cn('m-0 mb-4 text-[13px]', MUTED)}>This line from the xlsx doesn&apos;t match any product card. Add it to an existing card as an option, or create a new product.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="md" onClick={() => { setResolving(false); setResolved(true); }}>Add New Option</Button>
            <Button variant="accent" size="md" onClick={() => { setResolving(false); setResolved(true); }}>Add New Item</Button>
          </div>
        </ModalContent>
      </Modal>
    </div>
  );
}

function Placeholder({ text }: { text: string }) {
  return <div className={cn(CARD, 'grid min-h-[300px] place-items-center p-6 text-center')}><p className={cn('m-0 max-w-[420px] text-[13px]', MUTED)}>{text}</p></div>;
}
