-- 176: dashboard stage deadlines — per project, Priority on/off and the PM's own step times.
--
-- Every project after Clients Opportunity gets a time per step (lib/board/timeline.ts):
-- Finalization (Design proposal 2 weeks + MSCI 1 week), Technical / PO + PF 1 week, Production
-- 1 month, Shipped 1 month, Installation 1 month. By default they are laid out back from the
-- installation date; `priority` lays them out from the day the project entered Finalization.
-- A row exists only for a project someone changed: no row = default plan, standard times.
-- `item_key`: "no:<project number>" (every card of the project) or "<kind>:<id>" (a card with no
-- number) — the same key the board archive uses. `days`: {"technical": 21, …} step → days.
-- Read and written only through the app's API (service role); RLS is on with no policies.
-- Safe to run more than once.

create table if not exists public.board_timelines (
  item_key    text primary key check (item_key ~ '^(no:[0-9A-Z]{1,10}|[a-z_]+:.{1,80})$'),
  priority    boolean not null default false,
  days        jsonb not null default '{}'::jsonb,
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now()
);

alter table public.board_timelines enable row level security;

notify pgrst, 'reload schema';
