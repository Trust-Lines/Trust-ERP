'use client';

import * as React from 'react';
import { ArrowDownUp, CalendarDays, Ellipsis, Mail, Pencil, Phone, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { Avatar } from '@/components/ui/avatar';
import { Modal, ModalClose, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import { TagInput } from '@/components/ui/tag-input';
import { Select as FilterSelect } from '@/components/ui/select';
import {
  BRANCHES, byStart, installersOf, isActive, teamHeadcount, type Clash, type InstallTeam, type Installation,
} from '@/lib/installations/compute';
import type { InstallMember, MemberDraft } from '@/lib/installations/members';
import { BRANCH_COLOR, EmptyBox, HEADING } from './shared';

export type TeamDraft = { name: string; branch: string | null; members: string[]; size: number | null; notes: string | null; active: boolean };

type View = 'teams' | 'members';
type Sort = 'newest' | 'oldest' | 'name' | 'size';
type Availability = 'all' | 'free' | 'busy';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' },
  { value: 'name', label: 'Name A–Z' }, { value: 'size', label: 'Most members' },
];
const AVAIL: { value: Availability; label: string }[] = [
  { value: 'all', label: 'Availability' }, { value: 'free', label: 'Free now' }, { value: 'busy', label: 'On a job' },
];
const CONTROL = 'inline-flex h-10 w-auto shrink-0 cursor-pointer items-center gap-2 rounded-[6px] border border-solid border-[var(--ui-input-border)] bg-ui-input-bg px-3 text-[13px] font-medium leading-normal text-[var(--color-secondary-700)] dark:rounded-[6px] dark:border-[var(--ui-input-border)] dark:bg-ui-input-bg dark:px-3 dark:text-ui-heading [&_svg]:size-3.5';
const CHIP = 'inline-flex items-center rounded-[4px] py-0.5 text-[14px] font-medium leading-[1.4] whitespace-nowrap';

/** "16 OCT" */
const dayMonth = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).toUpperCase();

// Figma 654:39143 — T-Lines PM → Installation → Teams: the crews set up once and picked on each
// installation row. A card per team: its branch, installers, the job it's on now (or "Free") and
// the next two jobs (red when an installer is double-booked). Editing a team changes every row
// that uses it.
export function TeamsManagerTab({ teams, rows, today, clashes, canEdit, setupNeeded, onCreate, onUpdate, onDelete, onMemberRenamed }: {
  teams: InstallTeam[];
  rows: Installation[];
  today: string;
  clashes: Map<string, Clash[]>;
  canEdit: boolean;
  setupNeeded: boolean;
  projectByNo: Record<string, string>;
  onCreate: (t: TeamDraft) => Promise<boolean>;
  onUpdate: (id: string, t: TeamDraft) => Promise<boolean>;
  onDelete: (t: InstallTeam) => void;
  /** A member got a new name: the teams and row team texts that changed with it. */
  onMemberRenamed: (teams: InstallTeam[], rows: { id: string; team: string | null }[]) => void;
}) {
  const [info, setInfo] = React.useState<InstallMember[]>([]);
  const [editingMember, setEditingMember] = React.useState<Member | null>(null);
  React.useEffect(() => {
    let live = true;
    fetch('/api/installations/members').then(r => (r.ok ? r.json() : null)).then(b => { if (live && b?.members) setInfo(b.members); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const saveMember = async (original: string, d: MemberDraft) => {
    try {
      const res = await fetch('/api/installations/members', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ originalName: original, ...d }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Could not save the installer');
      const saved = body.member as InstallMember;
      setInfo(xs => [...xs.filter(x => x.id !== saved.id && x.name.toLowerCase() !== original.toLowerCase()), saved]);
      if (body.teams?.length || body.rows?.length) onMemberRenamed(body.teams ?? [], body.rows ?? []);
      toast.success(saved.name === original ? `${saved.name} saved` : `${original} is now ${saved.name} — teams and rows updated`);
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save the installer'); return false; }
  };
  const [editing, setEditing] = React.useState<InstallTeam | 'new' | null>(null);
  const [view, setView] = React.useState<View>('teams');
  const [q, setQ] = React.useState('');
  const [sort, setSort] = React.useState<Sort>('newest');
  const [avail, setAvail] = React.useState<Availability>('all');
  const [project, setProject] = React.useState('');
  const members = React.useMemo(() => buildMembers(teams, rows, clashes, today, info), [teams, rows, clashes, today, info]);
  // Projects someone is booked on (Members List "Project" filter).
  const projectOptions = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of members) for (const j of m.jobs) if (!seen.has(j.id)) seen.set(j.id, [j.project_no, j.project_name].filter(Boolean).join(' ') || '—');
    return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [members]);

  // Per team: current job and the upcoming ones.
  const plan = React.useMemo(() => {
    const out = new Map<string, { now: Installation | null; next: Installation[] }>();
    for (const t of teams) {
      const jobs = rows.filter(r => r.team_id === t.id && isActive(r)).sort(byStart);
      const now = jobs.find(j => j.planned_start && j.planned_start <= today && (j.planned_finish ?? j.planned_start) >= today) ?? null;
      const next = jobs.filter(j => j.planned_start && j.planned_start > today);
      out.set(t.id, { now, next });
    }
    return out;
  }, [teams, rows, today]);

  if (setupNeeded) {
    return (
      <div className="rounded-[10px] border border-ui-divider bg-ui-surface p-6 text-[13px] text-ui-body">
        Teams aren’t set up in the database yet. Run <code className="rounded bg-ui-page-bg px-1.5 py-0.5">supabase/migrations/143_install_teams.sql</code> in
        the Supabase SQL editor — it creates the teams from the workbook (TEAM A–D, EXPRESS EM, CVW) and links the rows to them.
      </div>
    );
  }

  const needle = q.trim().toLowerCase();
  const matches = (t: InstallTeam) => !needle || t.name.toLowerCase().includes(needle) || t.members.some(m => m.toLowerCase().includes(needle));
  const isFree = (t: InstallTeam) => !plan.get(t.id)?.now;
  const shownMembers = members
    .filter(m => !needle || [m.name, m.info?.phone, m.info?.email, m.info?.role].some(v => v?.toLowerCase().includes(needle)))
    .filter(m => avail === 'all' || (avail === 'free' ? !m.busyNow : m.busyNow))
    .filter(m => !project || m.jobs.some(j => j.id === project))
    .sort((a, b) => sort === 'newest' ? b.teamOrder - a.teamOrder
      : sort === 'oldest' ? a.teamOrder - b.teamOrder
      : sort === 'name' ? a.name.localeCompare(b.name)
      : b.jobs.length - a.jobs.length);
  const shownTeams = teams
    .filter(matches)
    .filter(t => avail === 'all' || (avail === 'free' ? isFree(t) : !isFree(t)))
    .sort((a, b) => sort === 'newest' ? b.sort_order - a.sort_order
      : sort === 'oldest' ? a.sort_order - b.sort_order
      : sort === 'name' ? a.name.localeCompare(b.name)
      : teamHeadcount(b) - teamHeadcount(a));

  return (
    <div className="flex flex-col gap-[30px]">
      {/* Figma 663:41092 — Teams / Members List */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ui-divider pb-3" role="tablist" aria-label="Teams view">
        {(['teams', 'members'] as View[]).map(v => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={cn('inline-flex h-[38px] cursor-pointer items-center rounded-[6px] border-0 px-4 text-[13px] text-[var(--color-secondary-700)] dark:text-ui-heading',
              view === v ? 'bg-[#CCD7E5] font-semibold dark:bg-[var(--color-secondary-700)] dark:text-white' : 'bg-transparent font-medium hover:bg-ui-hover-bg')}>
            {v === 'teams' ? 'Teams' : 'Members List'}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-[30px]">
        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="relative flex items-center">
            <Search size={16} className="pointer-events-none absolute left-2.5 text-ui-text-secondary" aria-hidden />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search member…" aria-label="Search team or member"
              className="h-10 w-[380px] max-w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg pl-[34px] pr-2.5 text-[13px] leading-[1.45] text-ui-heading outline-none placeholder:text-ui-text-secondary focus:border-[var(--ui-focus-ring)]" />
          </label>
          <span className="relative inline-flex items-center">
            <ArrowDownUp size={14} aria-hidden className="pointer-events-none absolute left-3 z-[1] text-[var(--color-secondary-700)] dark:text-ui-heading" />
            <FilterSelect aria-label="Sort teams" value={sort} onValueChange={v => setSort((v ?? 'newest') as Sort)} options={SORTS}
              className={cn(CONTROL, 'pl-[34px] dark:pl-[34px]')} />
          </span>
          <FilterSelect aria-label="Availability" value={avail} onValueChange={v => setAvail((v ?? 'all') as Availability)} options={AVAIL} className={CONTROL} />
          {view === 'members' && (
            <FilterSelect aria-label="Project" value={project} onValueChange={v => setProject(v ?? '')} className={CONTROL}
              options={[{ value: '', label: 'Project' }, ...projectOptions]} />
          )}
          {canEdit && (
            <Button size="md" className="ml-auto" onClick={() => setEditing('new')}><Plus /> New team</Button>
          )}
        </div>

        {view === 'teams'
          ? (shownTeams.length === 0
            ? <EmptyBox>{teams.length === 0 ? 'No teams yet.' : 'No teams match.'}</EmptyBox>
            : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {shownTeams.map(t => (
                  <TeamCard key={t.id} team={t} now={plan.get(t.id)?.now ?? null} next={plan.get(t.id)?.next ?? []} clashes={clashes}
                    canEdit={canEdit} onEdit={() => setEditing(t)} onDelete={() => onDelete(t)} />
                ))}
              </div>
            ))
          : <MembersList members={shownMembers} canEdit={canEdit} onEdit={setEditingMember} />}
      </div>

      <MemberFormModal
        member={editingMember}
        onClose={() => setEditingMember(null)}
        onSave={async d => { if (editingMember && await saveMember(editingMember.name, d)) setEditingMember(null); }}
      />

      <TeamFormModal
        open={editing !== null}
        team={editing === 'new' ? null : editing}
        onClose={() => setEditing(null)}
        onSave={async d => {
          const ok = editing === 'new' ? await onCreate(d) : editing ? await onUpdate(editing.id, d) : false;
          if (ok) setEditing(null);
        }}
      />
    </div>
  );
}

function TeamCard({ team: t, now, next, clashes, canEdit, onEdit, onDelete }: {
  team: InstallTeam; now: Installation | null; next: Installation[]; clashes: Map<string, Clash[]>;
  canEdit: boolean; onEdit: () => void; onDelete: () => void;
}) {
  const free = !now;
  const count = teamHeadcount(t);
  return (
    <div className={cn('flex flex-col gap-5 rounded-[11px] border py-2.5 pl-2.5 pr-3.5',
      free && t.active ? 'border-[var(--status-t0-fg)] bg-ui-page-bg' : 'border-ui-divider bg-ui-surface-elevated', !t.active && 'opacity-60')}>
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center gap-1.5">
              <span className={cn('truncate text-[20px] font-semibold tracking-[-0.44px] uppercase', HEADING)}>{t.name}</span>
              {t.branch && (
                <span className="inline-flex items-center rounded-[4px] px-4 py-0.5 text-[12px] font-medium leading-4 text-white" style={{ background: BRANCH_COLOR[t.branch] }}>{t.branch}</span>
              )}
              {!t.active && <span className="text-[12px] text-ui-text-secondary">Inactive</span>}
            </div>
            <span className="text-[14px] tracking-[-0.308px] text-ui-text-secondary">{count} Member{count === 1 ? '' : 's'}</span>
          </div>
          {now
            ? <span className={cn(CHIP, 'max-w-[60%] truncate px-2.5 text-[16px] bg-[var(--status-t7-bg)] text-[var(--status-t7-fg)]')} title={now.project_name ?? undefined}>
                {[now.project_no, now.project_name].filter(Boolean).join(' ')}
              </span>
            : <span className={cn(CHIP, 'px-2.5 text-[16px] bg-[var(--status-t0-bg)] text-[var(--status-t0-fg)]')}>Free</span>}
        </div>
        <div className="flex flex-wrap gap-1">
          {t.members.length
            ? t.members.map(m => (
                <span key={m} className={cn(CHIP, 'pl-1.5 pr-2 bg-[var(--color-secondary-700)] text-white dark:bg-primary-50 dark:text-primary-950')}>{m}</span>
              ))
            : <span className="text-[13px] italic text-ui-text-secondary">No installers named</span>}
        </div>
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          <span className="text-[16px] font-medium leading-[1.4] text-[var(--status-t0-fg)]">Next:</span>
          {next.length === 0
            ? <span className="text-[14px] text-ui-text-secondary">Nothing planned</span>
            : next.slice(0, 2).map(j => {
                const clash = clashes.get(j.id);
                const nos = clash ? [j.project_no, ...clash.map(c => c.projectNo)].filter(Boolean).join(', ') : j.project_no;
                return (
                  <span key={j.id} title={`${j.project_no ?? ''} ${j.project_name ?? ''}${clash ? `\nDouble-booked with ${clash.map(c => c.projectNo).join(', ')}` : ''}`}
                    className={cn(CHIP, 'gap-4 pl-1.5 pr-2',
                      clash ? 'bg-[var(--status-t10-bg)] text-[var(--status-t10-fg)]' : 'bg-[var(--status-t0-bg)] text-[var(--status-t0-fg)]')}>
                    <span>{nos || '—'}</span>
                    <span className="inline-flex items-center gap-1">{dayMonth(j.planned_start!)} <CalendarDays size={16} aria-hidden /></span>
                  </span>
                );
              })}
          {next.length > 2 && <span className="text-[13px] text-ui-text-secondary">+{next.length - 2}</span>}
        </div>
        {canEdit && <CardMenu name={t.name} onEdit={onEdit} onDelete={onDelete} />}
      </div>
    </div>
  );
}

/** The card's "…" button: Edit / Delete. */
function CardMenu({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <Menu>
      {/* Card-style trigger (Figma): small outlined pill, not a toolbar button. */}
      <MenuTrigger
        aria-label={`Actions for ${name}`}
        className="inline-flex h-5 w-[42px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-[var(--color-secondary-700)] bg-transparent text-[var(--color-secondary-700)] dark:border-ui-heading dark:text-ui-heading"
      >
        <Ellipsis size={20} />
      </MenuTrigger>
      <MenuContent side="top" className="w-40">
        <MenuItem onClick={onEdit}><Pencil /> Edit team</MenuItem>
        <MenuItem variant="destructive" onClick={onDelete}><Trash2 /> Delete team</MenuItem>
      </MenuContent>
    </Menu>
  );
}

/** One installer and the active jobs their name appears on (from each row's team text, so typed
 *  crews count too). */
interface Member { key: string; name: string; teamOrder: number; jobs: Installation[]; clashJobs: Set<string>; busyNow: boolean; info: InstallMember | null }

function buildMembers(teams: InstallTeam[], rows: Installation[], clashes: Map<string, Clash[]>, today: string, info: InstallMember[]): Member[] {
  const infoByKey = new Map(info.map(i => [i.name.trim().toLowerCase(), i]));
  const byKey = new Map<string, Member>();
  const add = (raw: string, order: number) => {
    const key = raw.trim().toLowerCase();
    if (!key) return;
    const had = byKey.get(key);
    if (!had) byKey.set(key, { key, name: raw.trim(), teamOrder: order, jobs: [], clashJobs: new Set(), busyNow: false, info: infoByKey.get(key) ?? null });
    else had.teamOrder = Math.max(had.teamOrder, order);
  };
  for (const t of teams) for (const m of t.members) add(m, t.sort_order);
  for (const r of rows) {
    if (!isActive(r) || !r.planned_start) continue;
    if ((r.planned_finish ?? r.planned_start) < today) continue;
    for (const who of installersOf(r.team)) {
      const m = byKey.get(who);
      if (!m) continue;
      m.jobs.push(r);
      if (clashes.get(r.id)?.some(c => c.people.includes(who))) m.clashJobs.add(r.id);
      if (r.planned_start <= today) m.busyNow = true;
    }
  }
  for (const m of byKey.values()) m.jobs.sort(byStart);
  return [...byKey.values()];
}

/** Figma 663:41118 — Members List: a card per installer with their jobs, red when double-booked. */
function MembersList({ members, canEdit, onEdit }: { members: Member[]; canEdit: boolean; onEdit: (m: Member) => void }) {
  if (members.length === 0) return <EmptyBox>No members match.</EmptyBox>;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {members.map(m => {
        const double = m.clashJobs.size > 0;
        return (
          <div key={m.key} className="flex flex-col gap-4 rounded-[11px] border border-ui-divider bg-ui-surface-elevated py-2.5 pl-2.5 pr-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <Avatar name={m.name} size="lg" className="size-[53px] rounded-[4px]" />
                <div className="flex min-w-0 flex-col">
                  <span className={cn('truncate text-[20px] font-semibold tracking-[-0.44px]', HEADING)}>{m.name}</span>
                  <span className="text-[14px] tracking-[-0.308px] text-ui-text-secondary">
                    {[m.info?.role, `${m.jobs.length} Job${m.jobs.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
                    {m.info && !m.info.active && ' · Inactive'}
                  </span>
                  {(m.info?.phone || m.info?.email) && (
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-ui-text-secondary">
                      {m.info.phone && <a href={`tel:${m.info.phone}`} className="inline-flex items-center gap-1 hover:underline"><Phone size={12} aria-hidden />{m.info.phone}</a>}
                      {m.info.email && <a href={`mailto:${m.info.email}`} className="inline-flex min-w-0 items-center gap-1 truncate hover:underline"><Mail size={12} aria-hidden />{m.info.email}</a>}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {m.info?.branch && (
                  <span className="inline-flex items-center rounded-[4px] px-2.5 py-0.5 text-[12px] font-medium leading-4 text-white" style={{ background: BRANCH_COLOR[m.info.branch as keyof typeof BRANCH_COLOR] }}>{m.info.branch}</span>
                )}
                {double
                  ? <span className={cn(CHIP, 'px-2.5 text-[16px] bg-[var(--status-t10-bg)] text-[var(--status-t10-fg)]')}>Double Booked</span>
                  : !m.busyNow && <span className={cn(CHIP, 'px-2.5 text-[16px] bg-[var(--status-t0-bg)] text-[var(--status-t0-fg)]')}>Free</span>}
                {canEdit && (
                  <button type="button" aria-label={`Edit ${m.name}`} title="Edit installer" onClick={() => onEdit(m)}
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[6px] border border-ui-divider bg-transparent text-ui-text-secondary hover:bg-ui-hover-bg hover:text-ui-heading">
                    <Pencil size={15} />
                  </button>
                )}
              </div>
            </div>
            {m.info?.notes && <p className="m-0 whitespace-pre-line text-[13px] text-ui-body">{m.info.notes}</p>}
            {m.jobs.length === 0
              ? <p className="m-0 text-[14px] text-ui-text-secondary">Nothing planned</p>
              : (
                <div className="flex flex-col gap-1">
                  {m.jobs.map(j => {
                    const red = m.clashJobs.has(j.id);
                    return (
                      <div key={j.id} title={red ? 'Double-booked: overlaps another of this installer’s jobs' : undefined}
                        className={cn('flex items-center justify-between gap-4 rounded-[4px] px-4 py-0.5 text-[14px] font-medium leading-[1.4]',
                          red ? 'bg-[var(--status-t10-bg)] text-[var(--status-t10-fg)]' : 'bg-[var(--status-t0-bg)] text-[var(--status-t0-fg)]')}>
                        <span className="flex min-w-0 items-center gap-4">
                          <span className="shrink-0">{j.project_no || '—'}</span>
                          <span className="truncate">{j.project_name}</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1">{dayMonth(j.planned_start!)} <CalendarDays size={16} aria-hidden /></span>
                      </div>
                    );
                  })}
                </div>
              )}
          </div>
        );
      })}
    </div>
  );
}

/** Edit one installer: name (renames them in every team and row) and their details. */
function MemberFormModal({ member, onClose, onSave }: {
  member: Member | null; onClose: () => void; onSave: (d: MemberDraft) => Promise<void>;
}) {
  const blank: MemberDraft = { name: '', phone: null, email: null, role: null, branch: null, notes: null, active: true };
  const [d, setD] = React.useState<MemberDraft>(blank);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!member) return;
    const i = member.info;
    setD({ name: member.name, phone: i?.phone ?? null, email: i?.email ?? null, role: i?.role ?? null, branch: i?.branch ?? null, notes: i?.notes ?? null, active: i?.active ?? true });
  }, [member]);
  const set = <K extends keyof MemberDraft>(k: K, v: MemberDraft[K]) => setD(x => ({ ...x, [k]: v }));
  const submit = async () => { setBusy(true); try { await onSave(d); } finally { setBusy(false); } };
  const renaming = !!member && d.name.trim() !== '' && d.name.trim() !== member.name;

  return (
    <Modal open={member !== null} onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent
        size="md"
        title={member ? `Edit ${member.name}` : 'Edit installer'}
        description="Their details on the Members List. A new name changes them in every team and installation row."
        footer={<>
          <ModalClose render={<Button variant="secondary" className={modalSecondaryButtonClass} />}>Cancel</ModalClose>
          <Button onClick={submit} loading={busy} disabled={!d.name.trim()}>Save installer</Button>
        </>}
      >
        <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <Field label="Name" required hint={renaming ? `Every team and row with “${member!.name}” will show “${d.name.trim()}”.` : undefined}>
            <input autoFocus value={d.name} onChange={e => set('name', e.target.value)} maxLength={40} className={INPUT} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Phone">
              <input type="tel" value={d.phone ?? ''} onChange={e => set('phone', e.target.value || null)} placeholder="+1 555 000 0000" className={INPUT} />
            </Field>
            <Field label="Email">
              <input type="email" value={d.email ?? ''} onChange={e => set('email', e.target.value || null)} className={INPUT} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role" hint="e.g. Lead installer, Helper">
              <input value={d.role ?? ''} onChange={e => set('role', e.target.value || null)} className={INPUT} />
            </Field>
            <Field label="Home branch">
              <FilterSelect aria-label="Home branch" value={d.branch ?? ''} onValueChange={v => set('branch', v || null)}
                options={[{ value: '', label: 'Any branch' }, ...BRANCHES.map(b => ({ value: b, label: b }))]} className="h-9 w-full" />
            </Field>
          </div>
          <Field label="Notes">
            <textarea rows={3} value={d.notes ?? ''} onChange={e => set('notes', e.target.value || null)} className={cn(INPUT, 'h-auto py-2')} />
          </Field>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
            <Checkbox checked={d.active} onCheckedChange={v => set('active', !!v)} />
            Active — still working with us
          </label>
          <button type="submit" hidden />
        </form>
      </ModalContent>
    </Modal>
  );
}

function TeamFormModal({ open, team, onClose, onSave }: {
  open: boolean; team: InstallTeam | null; onClose: () => void; onSave: (d: TeamDraft) => Promise<void>;
}) {
  const blank: TeamDraft = { name: '', branch: null, members: [], size: null, notes: null, active: true };
  const [d, setD] = React.useState<TeamDraft>(blank);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) setD(team ? { name: team.name, branch: team.branch, members: team.members, size: team.size, notes: team.notes, active: team.active } : blank);
     
  }, [open, team]);
  const set = <K extends keyof TeamDraft>(k: K, v: TeamDraft[K]) => setD(x => ({ ...x, [k]: v }));
  const submit = async () => { setBusy(true); try { await onSave(d); } finally { setBusy(false); } };

  return (
    <Modal open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent
        size="md"
        title={team ? `Edit ${team.name}` : 'New team'}
        description="Rows using this team change with it — its name, installers and head count."
        footer={<>
          <ModalClose render={<Button variant="secondary" className={modalSecondaryButtonClass} />}>Cancel</ModalClose>
          <Button onClick={submit} loading={busy} disabled={!d.name.trim()}>{team ? 'Save team' : 'Create team'}</Button>
        </>}
      >
        <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <Field label="Team name" required>
            <input autoFocus value={d.name} onChange={e => set('name', e.target.value)} placeholder="e.g. TEAM E" className={INPUT} />
          </Field>
          <Field label="Installers" hint="Type a name and press Enter. The double-booking check matches these names.">
            <TagInput value={d.members} onValueChange={v => set('members', v)} placeholder="Add installer…" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Head count" hint={d.members.length ? `${d.members.length} from the names` : 'For a crew with no names yet'}>
              <input inputMode="numeric" disabled={d.members.length > 0} value={d.members.length ? d.members.length : d.size ?? ''}
                onChange={e => set('size', e.target.value === '' ? null : Math.max(0, Math.floor(Number(e.target.value) || 0)))} className={INPUT} />
            </Field>
            <Field label="Home branch" hint="Optional — teams can work anywhere">
              <FilterSelect aria-label="Home branch" value={d.branch ?? ''} onValueChange={v => set('branch', v || null)}
                options={[{ value: '', label: 'Any branch' }, ...BRANCHES.map(b => ({ value: b, label: b }))]} className="h-9 w-full" />
            </Field>
          </div>
          <Field label="Notes">
            <textarea rows={2} value={d.notes ?? ''} onChange={e => set('notes', e.target.value || null)} className={cn(INPUT, 'h-auto py-2')} />
          </Field>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ui-body">
            <Checkbox checked={d.active} onCheckedChange={v => set('active', !!v)} />
            Active — inactive teams stay on their old rows but aren’t offered for new ones
          </label>
          <button type="submit" hidden />
        </form>
      </ModalContent>
    </Modal>
  );
}

export const INPUT = 'h-9 w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg px-3 text-[13px] text-ui-heading outline-none focus:border-[var(--ui-focus-ring)] disabled:opacity-60';

export function Field({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[12px] font-semibold text-ui-heading">{label}{required && <span className="text-[var(--status-t10-fg)]"> *</span>}</span>
      {children}
      {hint && <span className="text-[11px] text-ui-text-secondary">{hint}</span>}
    </label>
  );
}
