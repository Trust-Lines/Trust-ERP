// General tasks (Tasks page, migration 188): types and checks the browser and the API share.

export const TASKS_PAGE_KEY = 'page.tasks';
/** See and manage every task, not only the ones you are part of. */
export const TASKS_ALL_KEY = 'view.all_tasks';

export type TaskStatus = 'todo' | 'in_progress' | 'done';
export const TASK_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'done'];
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { todo: 'To Do', in_progress: 'In Progress', done: 'Done' };

export type TaskScope = 'involved' | 'mine' | 'created' | 'mentioned' | 'all';
export const TASK_SCOPES: TaskScope[] = ['involved', 'mine', 'created', 'mentioned', 'all'];

export interface Person { id: string; name: string }

export interface GeneralTask {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  project: { id: string; code: string; name: string | null } | null;
  assignee: Person | null;
  creator: Person | null;
  mentions: Person[];
  /** What the signed-in person may do with it. */
  canStatus: boolean;
  canEdit: boolean;
}

export interface TaskInput {
  title: string;
  description: string | null;
  projectId: string | null;
  assigneeId: string | null;
  mentionIds: string[];
  dueDate: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** Checks a create / edit body. `partial` (edit): only the fields present are checked and returned. */
export function parseTaskInput(body: unknown, partial = false): { ok: true; value: Partial<TaskInput> } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const out: Partial<TaskInput> = {};
  const has = (k: string) => !partial || k in b;

  if (has('title')) {
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (!title) return { ok: false, error: 'Write what the task is.' };
    if (title.length > 200) return { ok: false, error: 'The title is too long (200 characters at most).' };
    out.title = title;
  }
  if (has('description')) {
    const d = typeof b.description === 'string' ? b.description.trim() : '';
    if (d.length > 4000) return { ok: false, error: 'The description is too long (4000 characters at most).' };
    out.description = d || null;
  }
  if (has('projectId')) {
    if (b.projectId != null && b.projectId !== '' && !isUuid(b.projectId)) return { ok: false, error: 'Unknown project.' };
    out.projectId = isUuid(b.projectId) ? b.projectId : null;
  }
  if (has('assigneeId')) {
    if (b.assigneeId != null && b.assigneeId !== '' && !isUuid(b.assigneeId)) return { ok: false, error: 'Unknown person.' };
    out.assigneeId = isUuid(b.assigneeId) ? b.assigneeId : null;
  }
  if (has('mentionIds')) {
    const raw = Array.isArray(b.mentionIds) ? b.mentionIds : [];
    if (!raw.every(isUuid)) return { ok: false, error: 'Unknown person in mentions.' };
    const ids = [...new Set(raw as string[])];
    if (ids.length > 30) return { ok: false, error: 'Mention 30 people at most.' };
    out.mentionIds = ids;
  }
  if (has('dueDate')) {
    if (b.dueDate != null && b.dueDate !== '' && !(typeof b.dueDate === 'string' && DAY.test(b.dueDate))) return { ok: false, error: 'The due date is not a valid date.' };
    out.dueDate = typeof b.dueDate === 'string' && DAY.test(b.dueDate) ? b.dueDate : null;
  }
  return { ok: true, value: out };
}

export const isTaskStatus = (v: unknown): v is TaskStatus => typeof v === 'string' && (TASK_STATUSES as string[]).includes(v);
