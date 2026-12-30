-- 197: put a Sales deal on the T-Lines board as its own card (CRM Board → "Add to T-Lines board").
--
-- One job = one card, by the deal — not by the digits of its number. "12P-G", "12P-W", "12P-R" and
-- "12P-W-ST2" are four jobs of one client: four deals, four cards, each in its own stage. A placement
-- may take over Trust System projects (exact Trust project numbers) and installation plan rows of the
-- job: those cards then leave the board and this card stands for them.
--
--   decision 'placed'     on the board, in `stage`
--   decision 'dismissed'  "Not on the board" — the dashboard stops asking about this deal
--
-- The dashboard asks (a strip on top) about every deal that moves to READY TO START (sales_accepted)
-- or DEAL CLOSED (closed_won) from now on: opportunities.board_prompt_at is stamped by a trigger when
-- the stage changes into one of them. Deals already there before this migration are not stamped —
-- they are years of ClickUp history; add those one by one from the CRM Board.
--
-- RLS on with no policies: only the service-role API routes (own permission check) touch it (166 pattern).

create table if not exists public.board_deal_placements (
  id                 uuid primary key default gen_random_uuid(),
  deal_kind          text not null check (deal_kind in ('opportunity', 'potential')),
  deal_id            uuid not null,
  decision           text not null default 'placed' check (decision in ('placed', 'dismissed')),
  code               text check (code is null or (length(code) between 1 and 24)),
  stage              text check (stage is null or stage in ('opportunity', 'finalization', 'technical', 'to_production', 'in_production', 'shipped', 'ready', 'installation', 'completed')),
  trust_project_nos  text[] not null default '{}',
  install_ids        uuid[] not null default '{}',
  note               text,
  placed_by          uuid references public.profiles(id) on delete set null,
  placed_at          timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (deal_kind, deal_id),
  check (decision = 'dismissed' or (code is not null and stage is not null))
);
alter table public.board_deal_placements enable row level security;

alter table public.opportunities add column if not exists board_prompt_at timestamptz;
create index if not exists opportunities_board_prompt_idx on public.opportunities (board_prompt_at) where board_prompt_at is not null;

create or replace function public.opportunities_board_prompt() returns trigger
language plpgsql as $$
begin
  if new.stage in ('sales_accepted', 'closed_won')
     and (tg_op = 'INSERT' or old.stage is distinct from new.stage) then
    new.board_prompt_at := now();
  end if;
  return new;
end $$;

drop trigger if exists opportunities_board_prompt on public.opportunities;
create trigger opportunities_board_prompt before insert or update of stage on public.opportunities
  for each row execute function public.opportunities_board_prompt();

notify pgrst, 'reload schema';
