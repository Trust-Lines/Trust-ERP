-- 187: company-wide settings an admin picks in Settings (key → JSON value).
--
-- First use: 'project.required_fields' — which fields Projects → New project (short form) and
-- Send to Trust insist on (Settings → Project form; "Choose required project fields" switch on the
-- Roles page, GM until set). Until this runs, nothing is required.
-- Read and written only through the API with the service role; no browser access.
-- Additive; safe to run more than once.

create table if not exists public.app_settings (
  key        text primary key check (key ~ '^[a-z0-9_.]{1,60}$'),
  value      jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant all on public.app_settings to service_role;

notify pgrst, 'reload schema';
