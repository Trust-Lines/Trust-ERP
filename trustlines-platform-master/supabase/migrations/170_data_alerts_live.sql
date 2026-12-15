-- 170: data alerts run live (follows 169).
--
-- The checks now run whenever the data they look at changes (a ClickUp deal arrives or changes, a
-- PM moves a card on the board) and every 15 minutes for the Trust System, which can't tell us
-- about its changes. data_alert_runs logs each run (and keeps two runs from starting within a
-- minute of each other). The dashboard shows the open alerts to the General Manager / Ops Manager
-- and refreshes itself over Supabase Realtime when they change.
-- Additive; safe to run more than once.

create table if not exists public.data_alert_runs (
  id        uuid primary key default gen_random_uuid(),
  ran_at    timestamptz not null default now(),
  trigger   text not null check (char_length(trigger) <= 60),
  found     integer not null default 0,
  opened    integer not null default 0,
  resolved  integer not null default 0,
  skipped   text[] not null default '{}',
  error     text check (error is null or char_length(error) <= 500)
);
create index if not exists data_alert_runs_ran_at_idx on public.data_alert_runs (ran_at desc);
alter table public.data_alert_runs enable row level security;

-- Read access for the people who see them (General Manager / Ops Manager) — Realtime needs a
-- SELECT policy to deliver change events. Writes stay with the service role.
drop policy if exists "data_alerts_admin_read" on public.data_alerts;
create policy "data_alerts_admin_read" on public.data_alerts for select
  using (auth_role() in ('general_manager', 'ops_manager'));
drop policy if exists "data_alert_runs_admin_read" on public.data_alert_runs;
create policy "data_alert_runs_admin_read" on public.data_alert_runs for select
  using (auth_role() in ('general_manager', 'ops_manager'));

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['data_alerts', 'data_alert_runs']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;
