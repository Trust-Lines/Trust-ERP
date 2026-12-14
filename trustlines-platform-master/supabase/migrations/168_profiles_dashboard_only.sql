-- 168: "Dashboard only" people.
--
-- Some people (e.g. Trust Lines PMs while the Trust side of the app is not opened to them yet) are
-- added to the system but must see nothing except the Dashboard. An admin ticks "Dashboard only"
-- on the person (Team → Invite / Edit, ops / GM only), which sets profiles.dashboard_only.
-- The app then:
--   * redirects every page except /dashboard to /dashboard (middleware),
--   * shows only Dashboard in the menu,
--   * refuses every page permission except page.dashboard (requirePage / requireApiPage / userCan).
-- What they see on the Dashboard still follows their role (a Trust Lines PM sees PF, never PO).
--
-- Only the service role (the Team API) may change the flag — a trigger blocks a signed-in user
-- from clearing it on their own profile.
-- Additive; safe to run more than once.

alter table public.profiles add column if not exists dashboard_only boolean not null default false;

create or replace function public.profiles_guard_dashboard_only()
returns trigger
language plpgsql
as $$
begin
  if new.dashboard_only is distinct from old.dashboard_only
     and auth.uid() is not null
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'dashboard_only can only be changed by an admin';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard_dashboard_only on public.profiles;
create trigger profiles_guard_dashboard_only
  before update of dashboard_only on public.profiles
  for each row execute function public.profiles_guard_dashboard_only();
