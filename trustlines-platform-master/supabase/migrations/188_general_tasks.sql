-- 188: general tasks (Tasks page, /tasks) — tasks anyone with the page can give to a person,
-- optionally on a project, with people mentioned. Separate from Sales tasks (lead_tasks) and the
-- dashboard card tasks (trust_lines_tasks).
--
-- Written only through the API with the service role (app/api/tasks). Signed-in people may read
-- the rows they are part of (assignee, creator, mentioned); everything else goes through the API.
-- Additive; safe to run more than once.

create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 200),
  description  text check (description is null or char_length(description) <= 4000),
  project_id   uuid references public.projects(id) on delete set null,
  assignee_id  uuid references public.profiles(id) on delete set null,
  mention_ids  uuid[] not null default '{}',
  due_date     date,
  status       text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  completed_at timestamptz,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);

create index if not exists tasks_assignee_idx on public.tasks (assignee_id) where deleted_at is null;
create index if not exists tasks_created_by_idx on public.tasks (created_by) where deleted_at is null;
create index if not exists tasks_project_idx on public.tasks (project_id) where deleted_at is null;
create index if not exists tasks_mentions_idx on public.tasks using gin (mention_ids);
create index if not exists tasks_status_due_idx on public.tasks (status, due_date) where deleted_at is null;

alter table public.tasks enable row level security;
revoke all on public.tasks from anon, authenticated;
grant select on public.tasks to authenticated;
grant all on public.tasks to service_role;

drop policy if exists tasks_select_own on public.tasks;
create policy tasks_select_own on public.tasks
  for select to authenticated
  using (
    deleted_at is null
    and (assignee_id = (select auth.uid())
      or created_by = (select auth.uid())
      or (select auth.uid()) = any (mention_ids))
  );

notify pgrst, 'reload schema';
