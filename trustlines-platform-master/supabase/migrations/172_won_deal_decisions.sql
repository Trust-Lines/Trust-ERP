-- 172: Won deals with no project — what the team decided for each project number.
--
-- A deal closed (won) in ClickUp, but no system has a project for its number (not the Trust
-- System, not our projects, not the installation plan). ClickUp only says "DEAL CLOSED" — not
-- whether it is in production, shipped or done — so the board can't place it by itself. The
-- "Won deals — no project" page lists them and someone decides:
--   placed       put on the board in `stage` (also written to board_stage_overrides, 166), e.g.
--                Completed for a finished job
--   not_project  not a job to follow (a quote split, a duplicate …) — kept off the board
-- Deleting the row ("Undo") puts the number back on the to-decide list.
--
-- Additive only. RLS on with no policies — only the service-role API route, which runs its own
-- permission check, touches it (117 pattern). Safe to run more than once.

create table if not exists public.won_deal_decisions (
  project_no  text primary key check (project_no ~ '^([0-9]{1,8}|T[0-9]{1,6})$'),
  decision    text not null check (decision in ('placed', 'not_project')),
  stage       text check (stage is null or stage in ('opportunity', 'finalization', 'technical', 'to_production',
                'in_production', 'shipped', 'ready', 'installation', 'completed')),
  note        text check (note is null or char_length(note) <= 300),
  decided_by  uuid references public.profiles(id) on delete set null,
  decided_at  timestamptz not null default now()
);
alter table public.won_deal_decisions enable row level security;

notify pgrst, 'reload schema';
