-- 198: which year's project a dashboard card is (T-Lines board → card → Year).
--
-- A card that comes from the Trust System takes its year and half from there (the Trust Excel board's
-- halfYear / halfOfYear) and is never stored here. A card the Trust System doesn't know (a Sales deal,
-- a new project, a job placed by hand without a Trust project) gets its year typed in on the board:
-- one row per card, keyed like the board's other per-card settings (archiveKey: "no:490" or
-- "opportunity:<uuid>"). Half is optional.
--
-- RLS on with no policies: only the service-role API route (own permission check) touches it.

create table if not exists public.board_card_years (
  item_key    text primary key check (item_key ~ '^(no:[0-9A-Z]{1,10}|[a-z_]+:.{1,80})$'),
  year        integer not null check (year between 2020 and 2100),
  half        text check (half is null or half in ('FIRST_HALF', 'SECOND_HALF')),
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now()
);
alter table public.board_card_years enable row level security;

notify pgrst, 'reload schema';
