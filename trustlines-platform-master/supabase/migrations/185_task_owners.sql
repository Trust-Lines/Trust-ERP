-- 185: who handles what (Settings → Task owners).
--
-- My Tasks will put a real task in front of the right person: a Millwork PF waiting to be signed,
-- a PO to revise, an item on hold … This table says who that person is. One row per duty:
--   type:<TYPE>   the people who look after a type (MILLWORK, IMAGE, CEILING …) — they get its
--                 orders, PF / PO preparation and revisions
--   sign:t        the "T" signer (Trust System: WAITING_T_TO_SIGN on PF / PO)
--   hold:t        items on HOLD/T          hold:pm   items on HOLD/PM
--   payment       items waiting for payment
-- A row names groups (roles — every active person with that role) and / or single people.
-- Edited only through /api/settings/task-owners (service role, "Choose task owners" switch on the
-- Roles page); no browser access. Additive; safe to run more than once.

create table if not exists public.task_owners (
  key        text primary key check (key ~ '^(type:[A-Z0-9 _/&-]{1,40}|sign:t|hold:t|hold:pm|payment)$'),
  roles      text[] not null default '{}',
  user_ids   uuid[] not null default '{}',
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.task_owners enable row level security;
revoke all on public.task_owners from anon, authenticated;
