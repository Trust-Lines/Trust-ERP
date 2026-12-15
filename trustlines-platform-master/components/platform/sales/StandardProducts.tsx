'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Check, Package, Pencil, Plus, RotateCcw, Search, Settings2, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Modal, ModalClose, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import { CURRENCIES, formatMoney } from '@/lib/sales/documents';
import { filterProducts, type SalesProduct } from '@/lib/sales/products';

// Standard products (migration 173): the picker inside "Make an estimate", and the list editor
// for people with Roles page → "Manage standard products".

async function call<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((b as { error?: string }).error ?? 'Something went wrong');
  return b as T;
}

export function useStandardProducts(all = false) {
  const [products, setProducts] = useState<SalesProduct[] | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [notReady, setNotReady] = useState(false);
  const load = useCallback(async () => {
    try {
      const b = await call<{ products: SalesProduct[]; canManage: boolean; notReady?: boolean }>(`/api/sales/products${all ? '?all=1' : ''}`, 'GET');
      setProducts(b.products); setCanManage(!!b.canManage); setNotReady(!!b.notReady);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not load the products'); setProducts([]); }
  }, [all]);
  useEffect(() => { load(); }, [load]);
  return { products, canManage, notReady, reload: load };
}

const categoriesOf = (list: SalesProduct[]) => [...new Set(list.map(p => p.category).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b));

/**
 * Left side of the estimate editor: search / category filter and one row per product.
 * `onAdd` puts the product on the estimate; `addedCount` shows how many lines already use it.
 */
export function ProductPicker({ currency, addedCount, onAdd }: {
  currency: string;
  addedCount: (p: SalesProduct) => number;
  onAdd: (p: SalesProduct) => void;
}) {
  const { products, canManage, notReady, reload } = useStandardProducts();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const cats = useMemo(() => categoriesOf(products ?? []), [products]);
  const shown = useMemo(() => filterProducts(products ?? [], q, category), [products, q, category]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-ui-text-secondary"><Package className="size-3.5" /> Standard products</span>
        {canManage && <Button size="xs" variant="ghost" onClick={() => setManaging(true)}><Settings2 /> Manage</Button>}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ui-text-secondary" />
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search products…" className="pl-8" aria-label="Search products" />
      </div>
      {cats.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {[null, ...cats].map(c => (
            <button key={c ?? '_all'} type="button" onClick={() => setCategory(c)}
              className={cn('rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                category === c ? 'border-primary-700 bg-primary-700 text-primary-50 dark:border-primary-50 dark:bg-primary-50 dark:text-primary-950' : 'border-ui-divider text-ui-body hover:bg-ui-hover-bg')}>
              {c ?? 'All'}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-[200px] flex-1 overflow-y-auto rounded-[8px] border border-ui-divider">
        {products === null ? <p className="m-0 p-3 text-[12px] text-ui-text-secondary">Loading…</p>
          : notReady ? <p className="m-0 p-3 text-[12px] text-ui-text-secondary">Standard products need migration 173 to be applied.</p>
          : products.length === 0 ? (
            <div className="flex flex-col items-start gap-2 p-3 text-[12px] text-ui-text-secondary">
              <span>No standard products yet.{canManage ? '' : ' Ask a manager to add them.'} Lines can still be typed on the right.</span>
              {canManage && <Button size="xs" variant="secondary" onClick={() => setManaging(true)}><Plus /> Add products</Button>}
            </div>
          ) : shown.length === 0 ? <p className="m-0 p-3 text-[12px] text-ui-text-secondary">Nothing matches.</p> : (
            <ul className="m-0 list-none divide-y divide-ui-divider p-0">
              {shown.map(p => {
                const n = addedCount(p);
                return (
                  <li key={p.id} className="flex items-start gap-2 px-2.5 py-2 hover:bg-ui-hover-bg">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-semibold text-ui-heading" title={p.name}>{p.name}</div>
                      <div className="truncate text-[11px] text-ui-text-secondary">
                        {[p.code, p.category, p.unit && `per ${p.unit}`].filter(Boolean).join(' · ')}
                      </div>
                      {p.description && <div className="line-clamp-2 text-[11px] text-ui-body">{p.description}</div>}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={cn('text-[12px] font-semibold tabular-nums', p.currency !== currency && 'text-warning-dark')} title={p.currency !== currency ? `Priced in ${p.currency}; the estimate is in ${currency}` : undefined}>
                        {formatMoney(Number(p.unit_price), p.currency)}
                      </span>
                      <Button size="xs" variant={n ? 'secondary' : 'primary'} onClick={() => onAdd(p)} aria-label={`Add ${p.name}`}>
                        {n ? <><Check /> {n} · add</> : <><Plus /> Add</>}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
      {managing && <ProductManager onClose={() => { setManaging(false); reload(); }} />}
    </div>
  );
}

type Draft = { code: string; name: string; category: string; unit: string; unit_price: string; currency: string; description: string };
const emptyDraft = (currency = 'USD', category = ''): Draft => ({ code: '', name: '', category, unit: '', unit_price: '', currency, description: '' });
const toDraft = (p: SalesProduct): Draft => ({
  code: p.code ?? '', name: p.name, category: p.category ?? '', unit: p.unit ?? '',
  unit_price: String(p.unit_price), currency: p.currency, description: p.description ?? '',
});

/** Add / change / remove standard products (Roles page → "Manage standard products"). */
export function ProductManager({ onClose }: { onClose: () => void }) {
  const { products, notReady, reload } = useStandardProducts(true);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [busy, setBusy] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const [q, setQ] = useState('');
  const list = useMemo(() => filterProducts((products ?? []).filter(p => showRemoved || p.is_active), q, null), [products, showRemoved, q]);
  const removedCount = (products ?? []).filter(p => !p.is_active).length;
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft(d => ({ ...d, [k]: e.target.value }));

  async function save() {
    setBusy(true);
    try {
      if (editing === 'new') await call('/api/sales/products', 'POST', { product: draft });
      else if (editing) await call(`/api/sales/products/${editing}`, 'PATCH', draft);
      toast.success('Product saved');
      // Keep adding: a fresh row in the same category and currency.
      if (editing === 'new') setDraft(emptyDraft(draft.currency, draft.category)); else setEditing(null);
      await reload();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save'); } finally { setBusy(false); }
  }
  async function setActive(p: SalesProduct, is_active: boolean) {
    try { await call(`/api/sales/products/${p.id}`, 'PATCH', { is_active }); toast.success(is_active ? 'Product restored' : 'Product removed from the list'); await reload(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Failed'); }
  }

  const form = (
    <div className="grid grid-cols-6 gap-2 rounded-[8px] bg-ui-hover-bg p-3">
      <Input className="col-span-6 sm:col-span-3" value={draft.name} onChange={set('name')} placeholder="Name (what the customer reads) *" aria-label="Name" autoFocus />
      <Input className="col-span-3 sm:col-span-1" value={draft.code} onChange={set('code')} placeholder="Code" aria-label="Code" />
      <Input className="col-span-3 sm:col-span-2" value={draft.category} onChange={set('category')} placeholder="Category" aria-label="Category" list="sales-product-categories" />
      <Input className="col-span-2 sm:col-span-1" value={draft.unit} onChange={set('unit')} placeholder="Unit (pcs, m², set…)" aria-label="Unit" />
      <Input className="col-span-2 sm:col-span-1" type="number" min={0} step="any" value={draft.unit_price} onChange={set('unit_price')} placeholder="Price" aria-label="Sale price" />
      <div className="col-span-2 sm:col-span-1"><Select aria-label="Currency" value={draft.currency} options={CURRENCIES.map(c => ({ value: c, label: c }))} onValueChange={v => setDraft(d => ({ ...d, currency: v ?? 'USD' }))} /></div>
      <Input className="col-span-6 sm:col-span-3" value={draft.description} onChange={set('description')} placeholder="Short description (optional)" aria-label="Description" />
      <div className="col-span-6 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
        <Button size="sm" loading={busy} disabled={!draft.name.trim()} onClick={save}>{editing === 'new' ? 'Add product' : 'Save'}</Button>
      </div>
      <datalist id="sales-product-categories">{categoriesOf(products ?? []).map(c => <option key={c} value={c} />)}</datalist>
    </div>
  );

  return (
    <Modal open onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent size="xl" title="Standard products" description="Salespeople pick these on “Make an estimate”. Sale prices only — the customer sees the name, unit and price on the estimate."
        footer={<ModalClose render={<Button variant="secondary" className={modalSecondaryButtonClass} />}>Done</ModalClose>}>
        {notReady ? <p className="m-0 text-[12px] text-ui-text-secondary">Standard products need migration 173 to be applied.</p> : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ui-text-secondary" />
                <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search…" className="pl-8" aria-label="Search products" />
              </div>
              {removedCount > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setShowRemoved(s => !s)}>{showRemoved ? 'Hide' : 'Show'} removed ({removedCount})</Button>
              )}
              <Button size="sm" onClick={() => { setDraft(emptyDraft()); setEditing('new'); }}><Plus /> New product</Button>
            </div>
            {editing === 'new' && form}
            {products === null ? <p className="m-0 text-[12px] text-ui-text-secondary">Loading…</p> : list.length === 0 ? (
              <p className="m-0 text-[12px] text-ui-text-secondary">{products.length ? 'Nothing matches.' : 'No products yet — add the first one.'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-[12px]">
                  <thead><tr className="text-left text-ui-text-secondary">
                    <th className="pb-1 font-medium">Name</th><th className="pb-1 font-medium">Code</th><th className="pb-1 font-medium">Category</th>
                    <th className="pb-1 font-medium">Unit</th><th className="pb-1 text-right font-medium">Price</th><th className="w-[72px]" />
                  </tr></thead>
                  <tbody>
                    {list.map(p => editing === p.id ? (
                      <tr key={p.id}><td colSpan={6} className="py-1">{form}</td></tr>
                    ) : (
                      <tr key={p.id} className={cn('border-t border-ui-divider', !p.is_active && 'opacity-50')}>
                        <td className="py-1.5 pr-2"><div className="font-semibold text-ui-heading">{p.name}</div>{p.description && <div className="text-[11px] text-ui-text-secondary">{p.description}</div>}</td>
                        <td className="py-1.5 pr-2">{p.code ?? '—'}</td>
                        <td className="py-1.5 pr-2">{p.category ?? '—'}</td>
                        <td className="py-1.5 pr-2">{p.unit ?? '—'}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{formatMoney(Number(p.unit_price), p.currency)}</td>
                        <td className="py-1.5 text-right whitespace-nowrap">
                          {p.is_active ? <>
                            <Button size="icon-xs" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => { setDraft(toDraft(p)); setEditing(p.id); }}><Pencil /></Button>
                            <Button size="icon-xs" variant="ghost-destructive" aria-label={`Remove ${p.name}`} title="Remove from the list (estimates already made keep their lines)" onClick={() => setActive(p, false)}><Trash2 /></Button>
                          </> : <Button size="xs" variant="ghost" onClick={() => setActive(p, true)}><RotateCcw /> Restore</Button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </ModalContent>
    </Modal>
  );
}

