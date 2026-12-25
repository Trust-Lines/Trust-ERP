import { Suspense } from 'react';
import { requirePage } from '@/lib/permissions/requirePage';
import { TasksClient } from '@/components/platform/tasks/TasksClient';
import { TASKS_PAGE_KEY } from '@/lib/tasks/generalShared';

// Tasks (migration 188): the general task list, separate from Sales tasks. Give a task to anyone,
// optionally on a project, and mention people. ?new=1 opens the form, ?project=<id> pre-picks it.
export default async function TasksPage() {
  await requirePage(TASKS_PAGE_KEY);
  return (
    <Suspense>
      <TasksClient />
    </Suspense>
  );
}
