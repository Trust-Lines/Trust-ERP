-- 189: Design → Projects (/design) — one design record per project number, like the Design list
-- in ClickUp: a design starts before the deal closes (a number, no project yet) and follows the
-- project once it exists. Stages: New incoming → Ready to start → Working on it → Sent · waiting
-- client → Deal closed / Deal missed. The ClickUp fields are kept so the year-end import fits.
--
-- Written only through the API with the service role (app/api/design/projects); no direct access
-- for signed-in users. Additive; safe to run more than once.

create table if not exists public.design_projects (
  id               uuid primary key default gen_random_uuid(),
  project_no       text not null check (char_length(project_no) between 1 and 60),
  project_id       uuid references public.projects(id) on delete set null,
  name             text check (name is null or char_length(name) <= 300),
  brand            text check (brand is null or char_length(brand) <= 200),
  region           text,
  project_type     text,
  store_type       text,
  stage            text not null default 'new_incoming'
                   check (stage in ('new_incoming', 'ready_to_start', 'working_on_it', 'waiting_client', 'deal_closed', 'deal_missed')),
  stage_changed_at timestamptz not null default now(),
  designer_ids     uuid[] not null default '{}',
  design_status    text,
  todo             text,
  contact          text check (contact is null or char_length(contact) <= 2000),
  notes            text check (notes is null or char_length(notes) <= 4000),
  clickup_task_id  text,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz
);

-- One live design per number and per project.
create unique index if not exists design_projects_no_uidx
  on public.design_projects (upper(regexp_replace(project_no, '[\s\-_.]', '', 'g'))) where deleted_at is null;
create unique index if not exists design_projects_project_uidx
  on public.design_projects (project_id) where project_id is not null and deleted_at is null;
create unique index if not exists design_projects_clickup_uidx
  on public.design_projects (clickup_task_id) where clickup_task_id is not null;
create index if not exists design_projects_stage_idx on public.design_projects (stage) where deleted_at is null;
create index if not exists design_projects_designers_idx on public.design_projects using gin (designer_ids);

alter table public.design_projects enable row level security;
revoke all on public.design_projects from anon, authenticated;
grant all on public.design_projects to service_role;

notify pgrst, 'reload schema';
