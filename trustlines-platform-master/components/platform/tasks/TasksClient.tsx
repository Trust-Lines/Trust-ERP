'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { ClipboardList, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/feedback-states';
import { SkeletonTable } from '@/components/ui/skeleton';
import { ConfirmModal, Modal, ModalClose, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import { PANEL, TD_CLS, TH_CLS } from '@/components/platform/marketing/pr/shared';
import { formatDate } from '@/lib/formatDate';
import { cn } from '@/lib/utils';
import { todayKey } from '@/lib/myWorkspace/taskTypes';
import { TASK_STATUS_LABEL, type GeneralTask, type Person, type TaskScope, type TaskStatus } from '@/lib/tasks/generalShared';

type ProjectOption = { id: string; code: string; name: string | null };

const SCOPES: { value: TaskScope; label: string }[] = [
  { value: 'involved', label: 'Everything I’m in' },
  { value: 'mine', label: 'Assigned to me' },
  { value: 'created', label: 'Created by me' },
  { value: 'mentioned', label: 'Mentioning me' },
];
const STATUS_FILTERS = [
  { value: 'open', label: 'Open' }, { value: 'todo', label: 'To Do' }, { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done (last 60 days)' }, { value: 'all', label: 'All' },
];
const STATUS_OPTIONS = (['todo', 'in_progress', 'done'] as const).map(s => ({ value: s, label: TASK_STATUS_LABEL[s] }));
const STATUS_TONE: Record<TaskStatus, string> = { todo: 't2', in_progress: 't7', done: 't9' };
const FILTER = 'h-9 w-auto min-w-[150px]';
const LABEL = 'mb-1 block text-[12px] font-medium text-ui-body';

const projectLabel = (p: ProjectOption) => (p.name && p.name !== p.code ? `${p.code} — ${p.name}` : p.code);

export function TasksClient() {
  const router = useRouter();
  const params = useSearchParams();
  const [tasks, setTasks] = useState<GeneralTask[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [seesAll, setSeesAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<TaskScope>('involved');
  const [fStatus, setFStatus] = useState('open');
  const [fProject, setFProject] = useState(params.get('project') ?? '');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<{ task: GeneralTask | null } | null>(null);
  const [toDelete, setToDelete] = useState<GeneralTask | null>(null);
  const [today] = useState(() => todayKey());
  const focusId = params.get('task');

  const load = useCallback(async (withOptions: boolean) => {
    const res = await fetch(`/api/tasks?scope=${scope}${withOptions ? '&options=1' : ''}`).catch(() => null);
    const body = await res?.json().catch(() => ({})) as {
      tasks?: GeneralTask[]; people?: Person[]; projects?: ProjectOption[]; seesAll?: boolean; error?: string;
    } | undefined;
    if (!res?.ok) { setError(body?.error ?? 'Could not load the tasks.'); setTasks(prev => prev ?? []); return; }
    setError(null);
    setTasks(body?.tasks ?? []);
    if (body?.people) setPeople(body.people);
    if (body?.projects) setProjects(body.projects);
    setSeesAll(!!body?.seesAll);
  }, [scope]);

  // People and projects for the form come with the first load only.
  const optionsLoaded = useRef(false);
  useEffect(() => {
    const first = !optionsLoaded.current;
    optionsLoaded.current = true;
    void load(first);
  }, [load]);

  // ?new=1 (Dashboard → Create task) opens the form once.
  useEffect(() => {
    if (params.get('new') === '1') {
      setForm({ task: null });
      router.replace('/tasks' + (params.get('project') ? `?project=${params.get('project')}` : ''), { scroll: false });
    }
  }, [params, router]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (tasks ?? []).filter(t => {
      if (fStatus === 'open' ? t.status === 'done' : fStatus !== 'all' && t.status !== fStatus) return false;
      if (fProject && t.project?.id !== fProject) return false;
      if (q && !`${t.title} ${t.description ?? ''} ${t.project?.code ?? ''} ${t.assignee?.name ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, fStatus, fProject, query]);

  const projectFilterOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of tasks ?? []) if (t.project) seen.set(t.project.id, t.project.code);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }));
  }, [tasks]);

  const setStatus = async (t: GeneralTask, status: TaskStatus) => {
    if (status === t.status) return;
    setBusy(t.id);
    setTasks(list => list?.map(x => (x.id === t.id ? { ...x, status } : x)) ?? null);
    const res = await fetch(`/api/tasks/${t.id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      setTasks(list => list?.map(x => (x.id === t.id ? { ...x, status: t.status } : x)) ?? null);
      const body = await res?.json().catch(() => ({})) as { error?: string } | undefined;
      toast.error(body?.error ?? 'Could not save the status');
    }
  };

  const remove = async (t: GeneralTask) => {
    const res = await fetch(`/api/tasks/${t.id}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) {
      const body = await res?.json().catch(() => ({})) as { error?: string } | undefined;
      toast.error(body?.error ?? 'Could not delete the task');
      throw new Error('delete failed');
    }
    setTasks(list => list?.filter(x => x.id !== t.id) ?? null);
    toast.success('Task deleted');
  };

  const saved = (task: GeneralTask, isNew: boolean) => {
    setForm(null);
    setTasks(list => {
      const rest = (list ?? []).filter(x => x.id !== task.id);
      return isNew ? [task, ...rest] : (list ?? []).map(x => (x.id === task.id ? task : x));
    });
    toast.success(isNew ? 'Task created' : 'Task saved');
  };

  const scopes = seesAll ? [...SCOPES, { value: 'all' as const, label: 'All tasks' }] : SCOPES;
  const openCount = (tasks ?? []).filter(t => t.status !== 'done').length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[24px] font-semibold text-[var(--color-secondary-700)] dark:text-ui-heading">Tasks</h1>
          <p className="m-0 mt-1 text-[13px] text-ui-text-secondary">
            Give a task to anyone, on a project or not, and mention the people who should know.
            {tasks && <> · {openCount} open</>}
          </p>
        </div>
        <Button size="toolbar" onClick={() => setForm({ task: null })}><Plus aria-hidden /> New task</Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Which tasks" className="flex flex-wrap gap-1 rounded-[8px] border border-ui-divider bg-ui-surface-elevated p-1">
          {scopes.map(s => (
            <button
              key={s.value} type="button" role="tab" aria-selected={scope === s.value}
              onClick={() => { setScope(s.value); setTasks(null); }}
              className={cn(
                'h-8 rounded-[6px] px-3 text-[13px] font-medium outline-none focus-visible:outline-2 focus-visible:outline-ui-focus-ring',
                scope === s.value ? 'bg-ui-btn-accent text-ui-btn-accent-fg' : 'text-ui-body hover:bg-primary-50 dark:hover:bg-primary-700',
              )}
            >{s.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-[220px] max-w-full">
            <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ui-text-secondary" />
            <input
              type="search" aria-label="Search tasks" placeholder="Search tasks…" value={query} onChange={e => setQuery(e.target.value)}
              className="h-9 w-full rounded-[6px] border border-[var(--ui-input-border)] bg-ui-input-bg pl-8 pr-2.5 text-[13px] text-ui-heading outline-none placeholder:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-ui-focus-ring"
            />
          </div>
          <Select aria-label="Status" className={FILTER} options={STATUS_FILTERS} value={fStatus} onValueChange={v => setFStatus(v ?? 'open')} />
          {projectFilterOptions.length > 0 && (
            <Select aria-label="Project" className={cn(FILTER, 'max-w-[220px]')} value={fProject} onValueChange={v => setFProject(v ?? '')}
              options={[{ value: '', label: 'All projects' }, ...projectFilterOptions]} />
          )}
        </div>
      </div>

      <div className={cn(PANEL, 'overflow-hidden')}>
        {tasks === null ? (
          <div className="p-4"><SkeletonTable /></div>
        ) : error ? (
          <div className="p-6"><ErrorState title="Tasks aren’t available" description={error} /></div>
        ) : visible.length === 0 ? (
          <EmptyState size="sm" className="p-8" icon={<ClipboardList />}
            title={(tasks ?? []).length === 0 ? 'No tasks here yet.' : 'No tasks match these filters.'}
            description={(tasks ?? []).length === 0 ? 'Use “New task” to give someone a task.' : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-ui-divider">
                  <th className={TH_CLS}>Task</th>
                  <th className={TH_CLS}>Project</th>
                  <th className={TH_CLS}>Assignee</th>
                  <th className={TH_CLS}>Due</th>
                  <th className={TH_CLS}>Status</th>
                  <th className={TH_CLS}>From</th>
                  <th className={TH_CLS}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map(t => {
                  const overdue = t.status !== 'done' && !!t.dueDate && t.dueDate < today;
                  return (
                    <tr key={t.id} className={cn('border-b border-ui-divider last:border-0', focusId === t.id && 'bg-primary-50 dark:bg-primary-800')}>
                      <td className={cn(TD_CLS, 'min-w-[240px] max-w-[420px]')}>
                        <div className={cn('font-medium text-ui-heading', t.status === 'done' && 'line-through opacity-70')}>{t.title}</div>
                        {t.description && <div className="mt-0.5 line-clamp-2 whitespace-pre-line text-ui-text-secondary">{t.description}</div>}
                        {t.mentions.length > 0 && (
                          <div className="mt-1 text-[11px] text-ui-text-secondary">Mentioned: {t.mentions.map(m => `@${m.name}`).join(', ')}</div>
                        )}
                      </td>
                      <td className={TD_CLS}>
                        {t.project ? <Link href={`/projects/${t.project.id}`} className="text-primary-600 hover:underline dark:text-primary-300">{t.project.code}</Link> : <span className="text-ui-text-secondary">General</span>}
                      </td>
                      <td className={TD_CLS}>{t.assignee?.name ?? <span className="text-ui-text-secondary">Nobody</span>}</td>
                      <td className={cn(TD_CLS, 'whitespace-nowrap', overdue && 'font-semibold text-error-normal')}>{t.dueDate ? formatDate(t.dueDate) : '—'}</td>
                      <td className={TD_CLS}>
                        {t.canStatus ? (
                          <Select aria-label={`Status of ${t.title}`} disabled={busy === t.id} className="h-8 w-auto min-w-[130px] text-[12px]"
                            options={STATUS_OPTIONS} value={t.status} onValueChange={v => v && void setStatus(t, v as TaskStatus)} />
                        ) : (
                          <span className="inline-flex rounded-[4px] px-2 py-0.5 text-[12px] font-medium" style={{ background: `var(--status-${STATUS_TONE[t.status]}-bg)`, color: `var(--status-${STATUS_TONE[t.status]}-fg)` }}>
                            {TASK_STATUS_LABEL[t.status]}
                          </span>
                        )}
                      </td>
                      <td className={cn(TD_CLS, 'whitespace-nowrap text-ui-text-secondary')}>{t.creator?.name ?? '—'}</td>
                      <td className={cn(TD_CLS, 'whitespace-nowrap text-right')}>
                        {t.canEdit && (
                          <div className="inline-flex gap-1">
                            <Button variant="ghost" size="icon" aria-label={`Edit ${t.title}`} onClick={() => setForm({ task: t })}><Pencil /></Button>
                            <Button variant="ghost-destructive" size="icon" aria-label={`Delete ${t.title}`} onClick={() => setToDelete(t)}><Trash2 /></Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {form && (
        <TaskForm
          task={form.task} people={people} projects={projects}
          initialProject={form.task ? form.task.project?.id ?? '' : params.get('project') ?? ''}
          onClose={() => setForm(null)} onSaved={saved}
        />
      )}
      <ConfirmModal
        open={!!toDelete} onOpenChange={o => { if (!o) setToDelete(null); }}
        title="Delete this task?" tone="destructive" confirmLabel="Delete"
        description={toDelete?.title}
        onConfirm={async () => { if (toDelete) await remove(toDelete); setToDelete(null); }}
      />
    </div>
  );
}

function TaskForm({ task, people, projects, initialProject, onClose, onSaved }: {
  task: GeneralTask | null; people: Person[]; projects: ProjectOption[]; initialProject: string;
  onClose: () => void; onSaved: (t: GeneralTask, isNew: boolean) => void;
}) {
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [projectId, setProjectId] = useState(initialProject);
  const [assigneeId, setAssigneeId] = useState(task?.assignee?.id ?? '');
  const [mentionIds, setMentionIds] = useState<string[]>(task?.mentions.map(m => m.id) ?? []);
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const projectOptions = useMemo(() => projects.map(p => ({ value: p.id, label: projectLabel(p) })), [projects]);
  const personOptions = useMemo(() => people.map(p => ({ value: p.id, label: p.name })), [people]);
  const nameOf = (id: string) => people.find(p => p.id === id)?.name ?? 'Someone';
  // A task's project may be one this person can't pick from the list (e.g. given by a manager).
  const projectValue = projectOptions.find(o => o.value === projectId)
    ?? (projectId && task?.project?.id === projectId ? { value: projectId, label: task.project.code } : null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setErr('Write what the task is.'); return; }
    setSaving(true); setErr(null);
    const res = await fetch(task ? `/api/tasks/${task.id}` : '/api/tasks', {
      method: task ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, description, projectId: projectId || null, assigneeId: assigneeId || null, mentionIds, dueDate: dueDate || null }),
    }).catch(() => null);
    const body = await res?.json().catch(() => ({})) as { task?: GeneralTask; error?: string } | undefined;
    setSaving(false);
    if (!res?.ok || !body?.task) { setErr(body?.error ?? 'Could not save the task.'); return; }
    onSaved(body.task, !task);
  };

  return (
    <Modal open onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent
        title={task ? 'Edit task' : 'New task'}
        description="Pick a project if the task belongs to one. The assignee and mentioned people get a notification."
        footer={<>
          <ModalClose render={<Button variant="secondary" className={modalSecondaryButtonClass} />}>Cancel</ModalClose>
          <Button type="submit" form="task-form" disabled={saving}>{saving ? 'Saving…' : task ? 'Save' : 'Create task'}</Button>
        </>}
      >
        <form id="task-form" onSubmit={submit} className="space-y-3">
          <div>
            <label htmlFor="task-title" className={LABEL}>Task *</label>
            <Input id="task-title" value={title} maxLength={200} required onChange={e => setTitle(e.target.value)} placeholder="What needs to be done?" />
          </div>
          <div>
            <label htmlFor="task-desc" className={LABEL}>Details</label>
            <Textarea id="task-desc" value={description} maxLength={4000} rows={3} onChange={e => setDescription(e.target.value)} />
          </div>
          <div>
            <label htmlFor="task-project" className={LABEL}>Project (optional)</label>
            <Combobox id="task-project" aria-label="Project" placeholder="General — no project" emptyText="No project found"
              options={projectOptions} value={projectValue} onValueChange={o => setProjectId(o?.value ?? '')} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="task-assignee" className={LABEL}>Assign to</label>
              <Combobox id="task-assignee" aria-label="Assign to" placeholder="Pick a person" emptyText="Nobody found"
                options={personOptions} value={personOptions.find(o => o.value === assigneeId) ?? null}
                onValueChange={o => setAssigneeId(o?.value ?? '')} />
            </div>
            <div>
              <label htmlFor="task-due" className={LABEL}>Due date</label>
              <Input id="task-due" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
            </div>
          </div>
          <div>
            <label htmlFor="task-mention" className={LABEL}>Mention people</label>
            <Combobox id="task-mention" aria-label="Mention a person" placeholder="@ Add a person" emptyText="Nobody found"
              options={personOptions.filter(o => !mentionIds.includes(o.value))} value={null}
              onValueChange={o => { if (o) setMentionIds(ids => (ids.includes(o.value) ? ids : [...ids, o.value])); }} />
            {mentionIds.length > 0 && (
              <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0" aria-label="Mentioned people">
                {mentionIds.map(id => (
                  <li key={id} className="inline-flex items-center gap-1 rounded-full bg-primary-50 py-0.5 pl-2.5 pr-1 text-[12px] text-ui-body dark:bg-primary-700">
                    @{nameOf(id)}
                    <button type="button" aria-label={`Remove ${nameOf(id)}`} onClick={() => setMentionIds(ids => ids.filter(x => x !== id))}
                      className="inline-flex size-5 items-center justify-center rounded-full hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-ui-focus-ring dark:hover:bg-primary-600">
                      <X size={12} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {err && <p role="alert" className="m-0 text-[12px] text-error-normal">{err}</p>}
        </form>
      </ModalContent>
    </Modal>
  );
}
