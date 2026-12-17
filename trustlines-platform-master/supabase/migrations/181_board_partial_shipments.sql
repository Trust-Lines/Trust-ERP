-- 181: Partial Shipped (Dashboard → card → Partial shipped).
--
-- Part of a project leaves before the rest: a PM picks the shipped rows (the Trust System's PF
-- rows of the project) and those rows get a card of their own in "Partial Shipped"; the rest stay
-- where they are. When the part arrives it goes to Ready For Installation (marked as a part).
-- When the rest arrives too, the shipment is closed and the project is one card again in Ready.
--
--   items       the shipped rows' keys (lib/board/partialShip itemKey: "pf:<PF code>" or "<TYPE>#<n>")
--   closed_at   set when the two parts are joined (close_reason 'joined') or the PM undoes it
--               ('cancelled'). Rows are never deleted — they are the record of what left when.
--
-- One open shipment per project number. RLS on with no policies — only the service-role API
-- routes touch it (117 pattern). Additive.

create table if not exists public.board_partial_shipments (
  id           uuid primary key default gen_random_uuid(),
  project_no   text not null,
  items        text[] not null default '{}',
  shipped_on   date not null default current_date,
  arrived_on   date,
  note         text,
  closed_at    timestamptz,
  close_reason text check (close_reason is null or close_reason in ('joined', 'cancelled')),
  created_by   uuid references public.profiles(id) on delete set null,
  updated_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists board_partial_shipments_open_idx
  on public.board_partial_shipments (project_no) where closed_at is null;
alter table public.board_partial_shipments enable row level security;
