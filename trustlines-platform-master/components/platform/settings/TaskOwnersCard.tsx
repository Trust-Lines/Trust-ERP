'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ListChecks, Users, User, X } from 'lucide-react';
import { MultiFilter, type FilterOption } from '@/components/platform/production/MultiFilter';
import { FIXED_DUTIES, TYPE_KEY_PREFIX } from '@/lib/tasks/owners';

// Settings → Task owners: for every type (Millwork, Image, Ceiling …) and every other duty (T's
// signature, holds, payments) pick the groups (a role — everyone active in it) and / or people who
// handle it. My Tasks puts the matching work in front of them. Saved at once, one duty at a time.

interface Row { key: string; roles: string[]; userIds: string[] }
interface Data {
  rows: Row[];
  types: { type: string; rows: number }[];
  groups: { role: string; members: string[] }[];
  people: { id: string; name: string; role: string }[];
  trustError?: string | null;
}

const roleLabel = (r: string) => r.replace(/_/g, ' ');

export function TaskOwnersCard() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch('/api/settings/task-owners', { cache: 'no-store' }).catch(() => null);
    const body = await res?.json().catch(() => ({})) ?? {};
    if (!res?.ok) { setError(body.error ?? 'Task owners could not be loaded.'); return; }
    setData(body as Data);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const options: FilterOption[] = useMemo(() => !data ? [] : [
    ...data.groups.map(g => ({ value: `r:${g.role}`, label: `Group · ${roleLabel(g.role)} (${g.members.join(', ')})` })),
    ...data.people.map(p => ({ value: `u:${p.id}`, label: `${p.name}${p.role ? ` · ${roleLabel(p.role)}` : ''}` })),
  ], [data]);
  const personName = useMemo(() => new Map((data?.people ?? []).map(p => [p.id, p.name])), [data]);
  const membersOf = useMemo(() => new Map((data?.groups ?? []).map(g => [g.role, g.members])), [data]);

  const rowOf = (key: string): Row => data?.rows.find(r => r.key === key) ?? { key, roles: [], userIds: [] };

  async function save(key: string, next: Row) {
    if (!data) return;
    const prev = data.rows;
    setData({ ...data, rows: [...prev.filter(r => r.key !== key), next] });
    setSaving(key);
    const res = await fetch('/api/settings/task-owners', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, roles: next.roles, userIds: next.userIds }),
    }).catch(() => null);
    setSaving(null);
    if (!res?.ok) {
      const body = await res?.json().catch(() => ({})) ?? {};
      setData(d => d ? { ...d, rows: prev } : d);
      toast.error(body.error ?? 'Could not save');
    }
  }

  const pick = (key: string, sel: Set<string>) => save(key, {
    key,
    roles: [...sel].filter(v => v.startsWith('r:')).map(v => v.slice(2)),
    userIds: [...sel].filter(v => v.startsWith('u:')).map(v => v.slice(2)),
  });
  const drop = (key: string, value: string) => {
    const r = rowOf(key);
    void save(key, {
      key,
      roles: value.startsWith('r:') ? r.roles.filter(x => x !== value.slice(2)) : r.roles,
      userIds: value.startsWith('u:') ? r.userIds.filter(x => x !== value.slice(2)) : r.userIds,
    });
  };

  // How many people a duty reaches: everyone in its groups plus the people picked one by one.
  const reach = (r: Row) => {
    const names = new Set<string>();
    for (const role of r.roles) for (const n of membersOf.get(role) ?? []) names.add(n);
    for (const id of r.userIds) { const n = personName.get(id); if (n) names.add(n); }
    return [...names].sort();
  };

  // A plain function, not a component: a component made here would be new on every render and
  // close the picker after each tick.
  function dutyRow(dutyKey: string, title: string, hint: string) {
    const r = rowOf(dutyKey);
    const selected = new Set([...r.roles.map(x => `r:${x}`), ...r.userIds.map(x => `u:${x}`)]);
    const people = reach(r);
    return (
      <div key={dutyKey} className="grid grid-cols-1 gap-2 border-t border-ui-divider py-3 md:grid-cols-[220px_1fr]">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-ui-heading">{title}</div>
          <div className="text-[12px] text-ui-text-secondary">{hint}</div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {r.roles.map(role => (
              <Chip key={`r:${role}`} icon={<Users size={13} />} label={roleLabel(role)} onRemove={() => drop(dutyKey, `r:${role}`)} />
            ))}
            {r.userIds.map(id => (
              <Chip key={`u:${id}`} icon={<User size={13} />} label={personName.get(id) ?? 'Former member'} onRemove={() => drop(dutyKey, `u:${id}`)} />
            ))}
            <MultiFilter
              label={selected.size ? 'Change' : 'Choose who'}
              options={options} selected={selected}
              onChange={sel => void pick(dutyKey, sel)}
              searchPlaceholder="Search groups and people…" />
            {saving === dutyKey && <span className="text-[12px] text-ui-text-secondary">Saving…</span>}
          </div>
          <div className="text-[12px] text-ui-text-secondary">
            {people.length ? <>Goes to: <span className="text-ui-body">{people.join(', ')}</span></> : 'Nobody yet — this work shows on no one’s My Tasks.'}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-body" style={{ padding: 20 }}>
        <h2 className="m-0 flex items-center gap-2 text-[16px] font-bold"><ListChecks size={18} /> Task owners</h2>
        <p className="m-0 mt-1 max-w-[760px] text-[13px] text-ui-text-secondary">
          Who handles what. Pick a group (everyone with that role, now and later) and / or single people for each type and duty.
          My Tasks shows them the real work: rows to order, PF / PO to prepare, revise or sign, items on hold.
        </p>

        {error ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 text-[13px] text-ui-text-secondary">
            {error}
            <button type="button" onClick={() => void load()} className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-medium text-[var(--color-secondary-700)] underline dark:text-ui-heading">Try again</button>
          </div>
        ) : !data ? (
          <p className="mt-4 text-[13px] text-ui-text-secondary">Loading…</p>
        ) : (
          <div className="mt-5 flex flex-col">
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-wide text-ui-text-secondary">Types</h3>
            {data.trustError && (
              <p className="m-0 mb-2 text-[12px] text-ui-text-secondary">The Trust System couldn’t be read ({data.trustError}); only saved types are listed.</p>
            )}
            {data.types.length === 0 ? (
              <p className="m-0 border-t border-ui-divider py-3 text-[13px] text-ui-text-secondary">No types found in the Trust System yet.</p>
            ) : data.types.map(t => dutyRow(`${TYPE_KEY_PREFIX}${t.type}`, t.type.charAt(0) + t.type.slice(1).toLowerCase(),
              `${t.rows} row${t.rows === 1 ? '' : 's'} in the Trust System. Ordering, PF / PO preparation and revisions.`))}
            <h3 className="m-0 mb-1 mt-6 text-[13px] font-semibold uppercase tracking-wide text-ui-text-secondary">Signatures, holds and payments</h3>
            {FIXED_DUTIES.map(d => dutyRow(d.key, d.label, d.hint))}
          </div>
        )}
      </div>
    </div>
  );
}

function Chip({ icon, label, onRemove }: { icon: React.ReactNode; label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-ui-divider bg-ui-selected-bg pl-2 pr-1 text-[13px] text-ui-heading">
      {icon}{label}
      <button type="button" aria-label={`Remove ${label}`} onClick={onRemove}
        className="inline-flex size-6 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent text-ui-text-secondary hover:bg-ui-hover-bg">
        <X size={13} />
      </button>
    </span>
  );
}
