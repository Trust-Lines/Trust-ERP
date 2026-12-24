-- 182: Card notes (Dashboard → card pop-up → Notes).
--
-- Open notes on a project, like ClickUp comments: everyone who has the Dashboard reads them and
-- can add one. Keyed like the archive (lib/board/archive archiveKey): "no:<project number>" so
-- every card of the number shares its notes, else "<kind>:<card id>" for a card with no number.
--
--   deleted_at  set when the author (or the general manager) removes a note — rows are never
--               deleted, the list just stops showing them.
--
-- RLS on with no policies — only the service-role API route touches it (117 pattern). Additive.

create table if not exists public.board_notes (
  id          uuid primary key default gen_random_uuid(),
  note_key    text not null check (char_length(note_key) between 3 and 120),
  project_no  text,
  body        text not null check (char_length(body) between 1 and 4000),
  author_id   uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  deleted_by  uuid references public.profiles(id) on delete set null
);
create index if not exists board_notes_key_idx
  on public.board_notes (note_key, created_at desc) where deleted_at is null;
alter table public.board_notes enable row level security;
