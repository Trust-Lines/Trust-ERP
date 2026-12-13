-- 167: ClickUp → app live updates (webhook). New ClickUp items come in at once (same rules as the
-- nightly top-up) and an imported deal follows its ClickUp task — except a field someone changed in
-- the app: that one is left alone and the difference is shown on the deal ("ClickUp says …").
--
--   clickup_snapshot   the ClickUp value of each synced field as last seen ({column: value}). A field
--                      whose app value still equals it was not edited in the app, so ClickUp may
--                      update it. Backfilled below with today's values (imports copied ClickUp as is).
--   clickup_conflicts  fields where ClickUp changed but the app had been edited ({column: {clickup, at}}),
--                      plus "stage" / "kind" when ClickUp's Status OP moves the deal (decided by a person).
--   clickup_webhooks   the registered webhook(s): ClickUp's id and the secret that signs each call.
--   clickup_sync_state one row: a lock so one full top-up runs at a time, and a "dirty" flag so items
--                      created while it runs are picked up by one more pass.
--
-- Additive only. New tables: RLS on, no policies — only service-role routes with their own checks.

alter table public.opportunities       add column if not exists clickup_snapshot  jsonb;
alter table public.opportunities       add column if not exists clickup_conflicts jsonb;
alter table public.prospect_potentials add column if not exists clickup_snapshot  jsonb;
alter table public.prospect_potentials add column if not exists clickup_conflicts jsonb;

update public.opportunities set clickup_snapshot = jsonb_build_object(
  'title', title, 'brand', brand, 'external_stage_label', external_stage_label, 'external_project_code', external_project_code,
  'estimated_value', estimated_value, 'deposit', deposit, 'payment_raw', payment_raw, 'targeted', targeted,
  'to_do_raw', to_do_raw, 'request_raw', request_raw, 'direct_contact_raw', direct_contact_raw,
  'project_type_raw', project_type_raw, 'industry_raw', industry_raw, 'state', state, 'formatted_address', formatted_address,
  'source_raw_label', source_raw_label, 'tags', tags, 'deadline', deadline, 'stage', stage)
where external_source = 'clickup' and clickup_snapshot is null;

update public.prospect_potentials set clickup_snapshot = jsonb_build_object(
  'title', title, 'brand', brand, 'external_stage_label', external_stage_label, 'external_project_code', external_project_code,
  'estimated_value', estimated_value, 'deposit', deposit, 'payment_raw', payment_raw, 'targeted', targeted,
  'to_do_raw', to_do_raw, 'request_raw', request_raw, 'direct_contact_raw', direct_contact_raw,
  'project_type_raw', project_type_raw, 'industry_raw', industry_raw, 'state', state, 'formatted_address', formatted_address,
  'source_raw_label', source_raw_label, 'tags', tags, 'due_date', due_date, 'date_done', date_done)
where external_source = 'clickup' and clickup_snapshot is null;

create table if not exists public.clickup_webhooks (
  id          text primary key,              -- ClickUp's webhook id
  secret      text not null,
  endpoint    text not null,
  team_id     text not null,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.clickup_webhooks enable row level security;

create table if not exists public.clickup_sync_state (
  id             int primary key default 1 check (id = 1),
  running_since  timestamptz,
  dirty          boolean not null default false,
  last_event_at  timestamptz,
  last_run_at    timestamptz
);
insert into public.clickup_sync_state (id) values (1) on conflict (id) do nothing;
alter table public.clickup_sync_state enable row level security;

notify pgrst, 'reload schema';
