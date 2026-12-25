import { NextResponse } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { getRolePermissions } from '@/lib/permissions/server';
import { pageAllowed } from '@/lib/permissions/catalog';
import { logAudit } from '@/lib/audit/log';
import {
  TASK_COLS, TASKS_NOT_READY, decorate, loadPeople, loadProjectOptions, loadTasks, notifyTaskPeople,
  projectAllowed, tableMissing, unknownPeople, type TaskRow,
} from '@/lib/tasks/general';
import { TASKS_ALL_KEY, TASKS_PAGE_KEY, TASK_SCOPES, isUuid, parseTaskInput, type TaskScope } from '@/lib/tasks/generalShared';

// Tasks page (migration 188). GET lists the tasks the person is part of (or every task with the
// "See all tasks" switch); ?options=1 adds the people and projects for the form. POST creates one.

export async function GET(req: Request) {
  const { user, role, admin, deny } = await requireApiPage(TASKS_PAGE_KEY);
  if (deny) return deny;
  const seesAll = pageAllowed(role, await getRolePermissions(admin, role), TASKS_ALL_KEY);
  const url = new URL(req.url);
  const rawScope = url.searchParams.get('scope') ?? 'involved';
  const scope: TaskScope = (TASK_SCOPES as string[]).includes(rawScope) ? rawScope as TaskScope : 'involved';
  const project = url.searchParams.get('project');
  try {
    const [tasks, options] = await Promise.all([
      loadTasks(admin, user.id, seesAll, scope, isUuid(project) ? project : null),
      url.searchParams.get('options') === '1'
        ? Promise.all([loadPeople(admin), loadProjectOptions(admin, user.id, role)]).then(([people, projects]) => ({ people, projects }))
        : null,
    ]);
    return NextResponse.json({ tasks, seesAll, me: user.id, ...(options ?? {}) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (tableMissing(msg)) return NextResponse.json({ error: TASKS_NOT_READY }, { status: 503 });
    return NextResponse.json({ error: `Could not load tasks: ${msg}` }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { user, role, admin, deny } = await requireApiPage(TASKS_PAGE_KEY);
  if (deny) return deny;
  const seesAll = pageAllowed(role, await getRolePermissions(admin, role), TASKS_ALL_KEY);
  const parsed = parseTaskInput(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const input = parsed.value;
  const mentionIds = input.mentionIds ?? [];

  const people = [...new Set([input.assigneeId, ...mentionIds].filter(Boolean))] as string[];
  try {
    if ((await unknownPeople(admin, people)).length) return NextResponse.json({ error: 'Pick active people only.' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
  if (input.projectId && !(await projectAllowed(admin, input.projectId, user.id, role, seesAll))) {
    return NextResponse.json({ error: 'You can’t add tasks to that project.' }, { status: 403 });
  }

  const { data, error } = await admin.from('tasks').insert({
    title: input.title, description: input.description ?? null, project_id: input.projectId ?? null,
    assignee_id: input.assigneeId ?? null, mention_ids: mentionIds, due_date: input.dueDate ?? null,
    created_by: user.id,
  }).select(TASK_COLS).single();
  if (error) {
    if (tableMissing(error.message)) return NextResponse.json({ error: TASKS_NOT_READY }, { status: 503 });
    return NextResponse.json({ error: `Could not create the task: ${error.message}` }, { status: 500 });
  }
  const row = data as TaskRow;
  await logAudit({
    actorId: user.id, action: 'task.created', projectId: row.project_id, resource: `task:${row.id}`,
    newValue: { title: row.title, assignee: row.assignee_id, mentions: row.mention_ids, due: row.due_date },
  });
  await notifyTaskPeople(admin, row, user.id, row.assignee_id, mentionIds);
  const [task] = await decorate(admin, [row], user.id, seesAll);
  return NextResponse.json({ task }, { status: 201 });
}
