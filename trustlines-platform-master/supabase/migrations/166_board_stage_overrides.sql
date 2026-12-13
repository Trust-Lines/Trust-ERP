-- 166: a PM sets a project's dashboard stage by hand (TLines dashboard → card → Stage).
--
-- The board works a project's stage out by itself (Trust System items, Clients Opportunity deals,
-- the installation plan). The PROJECTS PROGRESS sheet the PMs kept by hand often disagreed (e.g.
-- "Shipped" here while the PM knew it was still in production). A row here wins over the worked-out
-- stage for every card of that project number, so the project shows once, where the PM put it,
-- until the PM sets it back to Automatic (the row is deleted).
--   project_no  the project number as the board matches it ("409") — digits, like projectNumber()
--   stage       the board section: opportunity, finalization, technical, to_production,
--               in_production, shipped, ready, installation, completed
--   note        optional — why (e.g. "waiting on the client's deposit")
--
-- Additive only. RLS on with no policies — only the service-role API route, which runs its own
-- permission check, touches it (117 pattern). Safe to run more than once.

create table if not exists public.board_stage_overrides (
  project_no  text primary key check (project_no ~ '^[0-9]{1,8}$'),
  stage       text not null check (stage in ('opportunity', 'finalization', 'technical', 'to_production',
                'in_production', 'shipped', 'ready', 'installation', 'completed')),
  note        text check (note is null or char_length(note) <= 300),
  set_by      uuid references public.profiles(id) on delete set null,
  set_at      timestamptz not null default now()
);
alter table public.board_stage_overrides enable row level security;

notify pgrst, 'reload schema';
