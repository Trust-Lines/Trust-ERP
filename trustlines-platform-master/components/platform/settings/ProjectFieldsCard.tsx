'use client';

// Settings → Project form: which fields Projects → New project (short form) and Send to Trust
// insist on. Nothing is required until picked here; region and service line always are.

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { OPTIONAL_FIELDS, type RequiredField } from '@/lib/settings/projectRequired';

export function ProjectFieldsCard() {
  const [required, setRequired] = useState<RequiredField[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch('/api/settings/project-fields', { cache: 'no-store' }).catch(() => null);
    const body = await res?.json().catch(() => ({})) ?? {};
    if (!res?.ok) { setError(body.error ?? 'Could not load the settings.'); return; }
    setRequired(body.required ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function toggle(key: RequiredField) {
    if (!required || saving) return;
    const prev = required;
    const next = prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key];
    setRequired(next);
    setSaving(true);
    const res = await fetch('/api/settings/project-fields', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ required: next }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const body = await res?.json().catch(() => ({})) ?? {};
      setRequired(prev);
      toast.error(body.error ?? 'Could not save');
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-[8px] border border-ui-divider bg-ui-surface-elevated p-5" aria-labelledby="pf-title">
      <div className="flex flex-col gap-1">
        <h2 id="pf-title" className="m-0 text-[16px] font-semibold text-ui-heading">Required project fields</h2>
        <p className="m-0 text-[13px] text-ui-body">
          What Projects → New project and Send to Trust insist on. Nothing ticked = nothing required.
          Region and service line are always needed: the project number and its Dropbox folder are made from them.
        </p>
      </div>
      {error && (
        <div role="alert" className="flex items-center gap-3 text-[13px] text-ui-body">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>Try again</button>
        </div>
      )}
      {!error && !required && <p className="m-0 text-[13px] text-ui-text-secondary" role="status">Loading…</p>}
      {required && (
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
          {OPTIONAL_FIELDS.map(f => {
            const on = required.includes(f.key);
            return (
              <li key={f.key}>
                <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
                  <input type="checkbox" checked={on} disabled={saving} onChange={() => void toggle(f.key)} />
                  {f.label}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
