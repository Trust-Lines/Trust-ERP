-- 175: the dashboard's Archive — a project the PMs no longer work on leaves the board, and
-- everything the board knew about it is kept in one place.
--
-- One row per archived card. `archive_key` is what the board hides: "no:<project number>" (every
-- card of that project: the deal, the Trust card, the installation) or "<kind>:<id>" for a card
-- without a number. `snapshot` holds, at archive time, the cards themselves plus the stage set by
-- hand, the PM assignments, the T Lines / Trust Lines tasks, the installation plan rows, our
-- projects and the Sales deals of that number. Nothing is deleted anywhere: restoring only sets
-- restored_at, and the card is back on the board.
-- Read and written only through the app's API (service role); RLS is on with no policies.
-- Safe to run more than once.

create table if not exists public.board_archive (
  id           uuid primary key default gen_random_uuid(),
  archive_key  text not null check (archive_key ~ '^(no:[0-9A-Z]{1,10}|[a-z_]+:.{1,80})$'),
  project_no   text,
  title        text not null,
  subtitle     text,
  region       text,
  reason       text,
  snapshot     jsonb not null default '{}'::jsonb,
  archived_by  uuid references public.profiles(id) on delete set null,
  archived_at  timestamptz not null default now(),
  restored_by  uuid references public.profiles(id) on delete set null,
  restored_at  timestamptz
);

-- A card is archived at most once at a time.
create unique index if not exists board_archive_active_key on public.board_archive (archive_key) where restored_at is null;
create index if not exists board_archive_archived_at on public.board_archive (archived_at desc);

alter table public.board_archive enable row level security;

notify pgrst, 'reload schema';
