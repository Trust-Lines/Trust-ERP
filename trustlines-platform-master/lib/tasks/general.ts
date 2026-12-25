// General tasks (Tasks page, migration 188): reading, access and notifications for the API.
// Everyone with the Tasks page sees the tasks they are part of (assignee, creator, mentioned);
// the "See all tasks" switch (view.all_tasks) sees and manages every task.
import { ownProjectsOnly } from '@/lib/permissions/ownProjects';
import { canAccessProject } from '@/lib/permissions/projectAccess';
import type { GeneralTask, Person, TaskScope, TaskStatus } from './generalShared';

/* eslint-disable @typescript-eslint/no-explicit-any */

export const TASK_COLS = 'id, title, description, project_id, assignee_id, mention_ids, due_date, status, completed_at, created_by, created_at';
const DONE_DAYS = 60;
const MAX_ROWS = 500;

export interface TaskRow {
  id: string; title: string; description: string | null; project_id: string | null;
  assignee_id: string | null; mention_ids: string[] | null; due_date: string | null;
  status: TaskStatus; completed_at: string | null; created_by: string | null; created_at: string;
}

export const isPartOf = (t: Pick<TaskRow, 'assignee_id' | 'created_by' | 'mention_ids'>, userId: string) =>
  t.assignee_id === userId || t.created_by === userId || (t.mention_ids ?? []).includes(userId);
/** Status: the assignee, the creator, or someone who manages all tasks. Mentioned people only read. */
export const canChangeStatus = (t: Pick<TaskRow, 'assignee_id' | 'created_by'>, userId: string, seesAll: boolean) =>
  seesAll || t.assignee_id === userId || t.created_by === userId;
/** Edit / delete: the creator, or someone who manages all tasks. */
export const canEditTask = (t: Pick<TaskRow, 'created_by'>, userId: string, seesAll: boolean) =>
  seesAll || t.created_by === userId;

export async function loadTasks(admin: any, userId: string, seesAll: boolean, scope: TaskScope, projectId: string | null): Promise<GeneralTask[]> {
  const doneSince = new Date(Date.now() - DONE_DAYS * 86_400_000).toISOString();
  let q = admin.from('tasks').select(TASK_COLS).is('deleted_at', null)
    .or(`status.neq.done,completed_at.gte."${doneSince}"`);
  if (scope === 'mine') q = q.eq('assignee_id', userId);
  else if (scope === 'created') q = q.eq('created_by', userId);
  else if (scope === 'mentioned') q = q.contains('mention_ids', [userId]);
  else if (scope !== 'all' || !seesAll) q = q.or(`assignee_id.eq.${userId},created_by.eq.${userId},mention_ids.cs.{${userId}}`);
  if (projectId) q = q.eq('project_id', projectId);
  const { data, error } = await q.order('due_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false }).limit(MAX_ROWS);
  if (error) throw new Error(error.message);
  return decorate(admin, (data ?? []) as TaskRow[], userId, seesAll);
}

export async function decorate(admin: any, rows: TaskRow[], userId: string, seesAll: boolean): Promise<GeneralTask[]> {
  const people = [...new Set(rows.flatMap(r => [r.assignee_id, r.created_by, ...(r.mention_ids ?? [])]).filter(Boolean))] as string[];
  const projects = [...new Set(rows.map(r => r.project_id).filter(Boolean))] as string[];
  const [pRes, prRes] = await Promise.all([
    people.length ? admin.from('profiles').select('id, full_name, email').in('id', people) : { data: [] },
    projects.length ? admin.from('projects').select('id, code, name').in('id', projects) : { data: [] },
  ]);
  const byPerson = new Map<string, Person>(((pRes.data ?? []) as { id: string; full_name: string | null; email: string | null }[])
    .map(p => [p.id, { id: p.id, name: p.full_name?.trim() || p.email?.split('@')[0] || 'Someone' }]));
  const byProject = new Map(((prRes.data ?? []) as { id: string; code: string; name: string | null }[]).map(p => [p.id, p]));
  const person = (id: string | null) => (id ? byPerson.get(id) ?? null : null);
  return rows.map(r => ({
    id: r.id, title: r.title, description: r.description, status: r.status,
    dueDate: r.due_date, completedAt: r.completed_at, createdAt: r.created_at,
    project: r.project_id && byProject.get(r.project_id) ? { id: r.project_id, code: byProject.get(r.project_id)!.code, name: byProject.get(r.project_id)!.name } : null,
    assignee: person(r.assignee_id), creator: person(r.created_by),
    mentions: (r.mention_ids ?? []).map(person).filter(Boolean) as Person[],
    canStatus: canChangeStatus(r, userId, seesAll),
    canEdit: canEditTask(r, userId, seesAll),
  }));
}

/** Active people a task can go to or mention. */
export async function loadPeople(admin: any): Promise<Person[]> {
  const { data, error } = await admin.from('profiles').select('id, full_name, email').eq('is_active', true).order('full_name').limit(1000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string; full_name: string | null; email: string | null }[])
    .map(p => ({ id: p.id, name: p.full_name?.trim() || p.email?.split('@')[0] || 'Someone' }));
}

/** Projects this person may put a task on — the same ones they can open. */
export async function loadProjectOptions(admin: any, userId: string, role: string): Promise<{ id: string; code: string; name: string | null }[]> {
  let q = admin.from('projects').select('id, code, name').is('deleted_at', null);
  if (await ownProjectsOnly(role, userId)) q = q.eq('tlines_pm_id', userId);
  const { data, error } = await q.order('code').limit(3000);
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; code: string; name: string | null }[];
}

/** People ids that are not active profiles (so a task can't go to an unknown or departed person). */
export async function unknownPeople(admin: any, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const { data, error } = await admin.from('profiles').select('id').in('id', ids).eq('is_active', true);
  if (error) throw new Error(error.message);
  const ok = new Set(((data ?? []) as { id: string }[]).map(p => p.id));
  return ids.filter(id => !ok.has(id));
}

export async function projectAllowed(admin: any, projectId: string, userId: string, role: string, seesAll: boolean): Promise<boolean> {
  const { data } = await admin.from('projects').select('id').eq('id', projectId).is('deleted_at', null).maybeSingle();
  if (!data) return false;
  return seesAll || canAccessProject(projectId, userId, role);
}

/** Tells the new assignee and newly mentioned people (never the person acting). */
export async function notifyTaskPeople(admin: any, task: Pick<TaskRow, 'id' | 'title' | 'project_id'>, actorId: string,
  assigneeId: string | null, mentionIds: string[]): Promise<void> {
  const rows: Record<string, unknown>[] = [];
  const link = `/tasks?task=${task.id}`;
  if (assigneeId && assigneeId !== actorId) {
    rows.push({ user_id: assigneeId, project_id: task.project_id, type: 'task', title: 'New task for you', body: task.title, link });
  }
  for (const id of mentionIds) {
    if (id === actorId || id === assigneeId) continue;
    rows.push({ user_id: id, project_id: task.project_id, type: 'task', title: 'You were mentioned in a task', body: task.title, link });
  }
  if (!rows.length) return;
  const { error } = await admin.from('notifications').insert(rows);
  if (error) console.error('[tasks] notify:', error.message);
}

export const TASKS_NOT_READY = 'Tasks are not set up yet — migration 188 must be run first.';
export const tableMissing = (msg: string | undefined) => !!msg && /tasks/.test(msg) && /(does not exist|schema cache|not find)/i.test(msg);
