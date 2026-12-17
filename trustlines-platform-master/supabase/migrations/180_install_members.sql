-- 180: Installation team members (T-Lines PM → Installation → Teams → Members List).
--
-- A team lists its installers by name (install_teams.members, 143). This keeps each installer's
-- details next to the name — phone, email, role, home branch, notes — editable on the Members List.
-- The name is the link: renaming someone there renames them in every team (and in the rows'
-- team text), so the double-booking check keeps matching.
--
-- RLS on with no policies — only the service-role API routes touch it (117 pattern). Additive.

create table if not exists public.install_members (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  phone       text,
  email       text,
  role        text,
  branch      text check (branch is null or branch in ('NE', 'SE', 'NW', 'CVW')),
  notes       text,
  active      boolean not null default true,
  updated_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists install_members_name_idx on public.install_members (lower(name));
alter table public.install_members enable row level security;
