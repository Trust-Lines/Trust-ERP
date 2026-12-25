import { NextResponse } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { logAudit } from '@/lib/audit/log';
import {
  TASK_COLS, TASKS_NOT_READY, canChangeStatus, canEditTask, decorate, isPartOf, notifyTaskPeople,
  projectAllowed, tableMissing, unknownPeople, type TaskRow,
} from '@/lib/tasks/general';
import { TASKS_ALL_KEY, TASKS_PAGE_KEY, isTaskStatus, isUuid, parseTaskInput } from '@/lib/tasks/generalShared';

type Params = { params: Promise<{ id: string }> };

// One general task (migration 188).
//   POST   { status }  — status change (also what My Tasks sends): assignee, creator, all-tasks
//   PATCH  { title, description, projectId, assigneeId, mentionIds, dueDate, status } — creator, all-tasks
//   DELETE             — soft delete: creator, all-tasks

async function load(id: string) {
  const auth = await requireApiPage(TASKS_PAGE_KEY);
  if (auth.deny) return { deny: auth.deny } as const;
  const { user, role, admin } = auth;
  if (!isUuid(id)) return { deny: NextResponse.json({ error: 'Not found' }, { status: 404 }) } as const;
  const seesAll = pageAllowed(role, await getRolePermissions(admin, role), TASKS_ALL_KEY);
  const { data, error } = await admin.from('tasks').select(TASK_COLS).eq('id', id).is('deleted_at', null).maybeSingle();
  if (error) {
    const status = tableMissing(error.message) ? 503 : 500;
    return { deny: NextResponse.json({ error: status === 503 ? TASKS_NOT_READY : error.message }, { status }) } as const;
  }
  const row = data as TaskRow | null;
  if (!row || (!seesAll && !isPartOf(row, user.id))) return { deny: NextResponse.json({ error: 'Not found' }, { status: 404 }) } as const;
  return { deny: null, user, role, admin, seesAll, row } as const;
}

const statusPatch = (status: string, prev: TaskRow) => ({
  status, completed_at: status === 'done' ? (prev.status === 'done' ? prev.completed_at : new Date().toISOString()) : null,
});

export async function POST(req: Request, { params }: Params) {
  const ctx = await load((await params).id);
  if (ctx.deny) return ctx.deny;
  const { user, admin, seesAll, row } = ctx;
  if (!canChangeStatus(row, user.id, seesAll)) return NextResponse.json({ error: 'Only the assignee or the creator can change this task.' }, { status: 403 });
  const body = await req.json().catch(() => ({})) as { status?: unknown };
  if (!isTaskStatus(body.status)) return NextResponse.json({ error: 'Unknown status.' }, { status: 400 });
  if (body.status === row.status) return NextResponse.json({ ok: true });
  const { error } = await admin.from('tasks').update({ ...statusPatch(body.status, row), updated_at: new Date().toISOString() }).eq('id', row.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'task.status_changed', projectId: row.project_id, resource: `task:${row.id}`, oldValue: { status: row.status }, newValue: { status: body.status } });
  if (body.status === 'done' && row.created_by && row.created_by !== user.id) {
    await admin.from('notifications').insert({ user_id: row.created_by, project_id: row.project_id, type: 'task', title: 'Task done', body: row.title, link: `/tasks?task=${row.id}` });
  }
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request, { params }: Params) {
  const ctx = await load((await params).id);
  if (ctx.deny) return ctx.deny;
  const { user, role, admin, seesAll, row } = ctx;
  if (!canEditTask(row, user.id, seesAll)) return NextResponse.json({ error: 'Only the creator can edit this task.' }, { status: 403 });
  const raw = await req.json().catch(() => ({})) as Record<string, unknown>;
  const parsed = parseTaskInput(raw, true);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const v = parsed.value;
  if ('status' in raw && !isTaskStatus(raw.status)) return NextResponse.json({ error: 'Unknown status.' }, { status: 400 });

  const newPeople = [...new Set([v.assigneeId, ...(v.mentionIds ?? [])].filter(Boolean))] as string[];
  if ((await unknownPeople(admin, newPeople)).length) return NextResponse.json({ error: 'Pick active people only.' }, { status: 400 });
  if (v.projectId && v.projectId !== row.project_id && !(await projectAllowed(admin, v.projectId, user.id, role, seesAll))) {
    return NextResponse.json({ error: 'You can’t add tasks to that project.' }, { status: 403 });
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (v.title !== undefined) patch.title = v.title;
  if (v.description !== undefined) patch.description = v.description;
  if (v.projectId !== undefined) patch.project_id = v.projectId;
  if (v.assigneeId !== undefined) patch.assignee_id = v.assigneeId;
  if (v.mentionIds !== undefined) patch.mention_ids = v.mentionIds;
  if (v.dueDate !== undefined) patch.due_date = v.dueDate;
  if (isTaskStatus(raw.status)) Object.assign(patch, statusPatch(raw.status, row));

  const { data, error } = await admin.from('tasks').update(patch).eq('id', row.id).select(TASK_COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const next = data as TaskRow;
  await logAudit({
    actorId: user.id, action: 'task.updated', projectId: next.project_id, resource: `task:${row.id}`,
    oldValue: { title: row.title, assignee: row.assignee_id, mentions: row.mention_ids, due: row.due_date, status: row.status, project: row.project_id },
    newValue: { title: next.title, assignee: next.assignee_id, mentions: next.mention_ids, due: next.due_date, status: next.status, project: next.project_id },
  });
  // Only people newly given the task or newly mentioned hear about it.
  const newAssignee = next.assignee_id && next.assignee_id !== row.assignee_id ? next.assignee_id : null;
  const newMentions = (next.mention_ids ?? []).filter(id => !(row.mention_ids ?? []).includes(id));
  await notifyTaskPeople(admin, next, user.id, newAssignee, newMentions);
  const [task] = await decorate(admin, [next], user.id, seesAll);
  return NextResponse.json({ task });
}

export async function DELETE(_req: Request, { params }: Params) {
  const ctx = await load((await params).id);
  if (ctx.deny) return ctx.deny;
  const { user, admin, seesAll, row } = ctx;
  if (!canEditTask(row, user.id, seesAll)) return NextResponse.json({ error: 'Only the creator can delete this task.' }, { status: 403 });
  const { error } = await admin.from('tasks').update({ deleted_at: new Date().toISOString() }).eq('id', row.id).is('deleted_at', null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await logAudit({ actorId: user.id, action: 'task.deleted', projectId: row.project_id, resource: `task:${row.id}`, oldValue: { title: row.title } });
  return NextResponse.json({ ok: true });
}
