-- 200: T-Lines board stage "Active Opportunity".
--
-- Rule (GM, 30/12/2026): once a customer has a deal that moves to Deal closed, its other open deals
-- (not won, not lost) are shown on the T-Lines board in Active Opportunity, right after Clients
-- Opportunity — also for customers that are not key clients. A customer with no closed deal never
-- comes to the board for it. It works from now on only: deals already closed before this migration
-- do not count (won_at stays empty for them), cards on the board today are moved by hand.
--
--   opportunities.won_at   when the deal moved to Deal closed (closed_won); set by the trigger below.
--   'active_opportunity'   allowed in the board stage checks (overrides 166, won-deal decisions 172,
--                          placements 197), so a card can be moved there / back by hand.
-- Additive. Safe to run more than once.

alter table public.opportunities add column if not exists won_at timestamptz;
create index if not exists opportunities_won_at_idx on public.opportunities (won_at) where won_at is not null;

create or replace function public.opportunities_set_won_at() returns trigger
language plpgsql as $$
begin
  if new.stage = 'closed_won' and (tg_op = 'INSERT' or old.stage is distinct from new.stage) then
    new.won_at := now();
  end if;
  return new;
end $$;

drop trigger if exists opportunities_won_at on public.opportunities;
create trigger opportunities_won_at before insert or update of stage on public.opportunities
  for each row execute function public.opportunities_set_won_at();

-- The stage checks: drop the old one (whatever its name), add one with the new stage.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass::text as tbl, c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public.board_stage_overrides'::regclass, 'public.won_deal_decisions'::regclass, 'public.board_deal_placements'::regclass)
      and pg_get_constraintdef(c.oid) ilike '%stage%in_production%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

alter table public.board_stage_overrides add constraint board_stage_overrides_stage_check
  check (stage in ('opportunity', 'active_opportunity', 'finalization', 'technical', 'to_production', 'in_production', 'shipped', 'ready', 'installation', 'completed'));
alter table public.won_deal_decisions add constraint won_deal_decisions_stage_check
  check (stage is null or stage in ('opportunity', 'active_opportunity', 'finalization', 'technical', 'to_production', 'in_production', 'shipped', 'ready', 'installation', 'completed'));
alter table public.board_deal_placements add constraint board_deal_placements_stage_check
  check (stage is null or stage in ('opportunity', 'active_opportunity', 'finalization', 'technical', 'to_production', 'in_production', 'shipped', 'ready', 'installation', 'completed'));

notify pgrst, 'reload schema';
