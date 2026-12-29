-- Private projects: published projects that the public gallery does not show,
-- revealed only to a visitor who types an access code on /projects.
-- The ERP marks projects private and manages the codes; the website never
-- reads codes, it only calls web_unlock_projects(code).
-- Requires 118. Idempotent: safe to run more than once.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tables
alter table public.web_projects
  add column if not exists is_private boolean not null default false;  -- true: hidden from the public gallery

-- One row per code. Only the bcrypt hash is stored: a code cannot be read back,
-- only replaced (web_set_access_code).
create table if not exists public.web_access_codes (
  id          uuid primary key default gen_random_uuid(),
  label       text not null,                    -- ERP-only name, e.g. "Prince Market group"
  code_hash   text not null,                    -- extensions.crypt(code, gen_salt('bf'))
  is_active   boolean not null default true,
  expires_at  timestamptz,                      -- null: never expires
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Which private projects a code reveals (a project can belong to several codes).
create table if not exists public.web_project_access (
  code_id     uuid not null references public.web_access_codes(id) on delete cascade,
  project_id  uuid not null references public.web_projects(id) on delete cascade,
  primary key (code_id, project_id)
);
create index if not exists web_project_access_project_idx on public.web_project_access(project_id);

-- Failed unlock attempts, for throttling. Not readable by anyone but definer functions.
create table if not exists public.web_access_attempts (
  id          bigint generated always as identity primary key,
  client      text not null,                    -- visitor IP as passed by the website server
  created_at  timestamptz not null default now()
);
create index if not exists web_access_attempts_time_idx on public.web_access_attempts(created_at);
create index if not exists web_access_attempts_client_idx on public.web_access_attempts(client, created_at);

drop trigger if exists web_access_codes_touch on public.web_access_codes;
create trigger web_access_codes_touch before update on public.web_access_codes
  for each row execute function public.web_touch_updated_at();

-- ---------------------------------------------------------------- RLS
alter table public.web_access_codes    enable row level security;
alter table public.web_project_access  enable row level security;
alter table public.web_access_attempts enable row level security;

-- Codes and links: editors only (the anon website never sees them).
drop policy if exists "web_access_codes edit" on public.web_access_codes;
create policy "web_access_codes edit" on public.web_access_codes
  for all using (public.web_can_edit()) with check (public.web_can_edit());

drop policy if exists "web_project_access edit" on public.web_project_access;
create policy "web_project_access edit" on public.web_project_access
  for all using (public.web_can_edit()) with check (public.web_can_edit());
-- web_access_attempts: no policies on purpose (no direct access at all).

-- Public read now excludes private projects (replaces the 118 policies).
drop policy if exists "web_projects public read" on public.web_projects;
create policy "web_projects public read" on public.web_projects
  for select using ((is_published and not is_private) or public.web_can_edit());

drop policy if exists "web_photos public read" on public.web_project_photos;
create policy "web_photos public read" on public.web_project_photos
  for select using (exists (select 1 from public.web_projects p
                            where p.id = project_id
                              and ((p.is_published and not p.is_private) or public.web_can_edit())));

drop policy if exists "web_sections public read" on public.web_project_sections;
create policy "web_sections public read" on public.web_project_sections
  for select using (exists (select 1 from public.web_projects p
                            where p.id = project_id
                              and ((p.is_published and not p.is_private) or public.web_can_edit())));

-- ---------------------------------------------------------------- ERP: set or replace a code
-- Creates a code when p_id is null, otherwise replaces that code's secret (and label).
-- Returns the code id. Allowed for the service role (ERP API layer) and web_can_edit() users.
create or replace function public.web_set_access_code(p_id uuid, p_label text, p_code text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_id uuid;
begin
  if not (auth.role() = 'service_role' or public.web_can_edit()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_code is null or length(trim(p_code)) < 8 then
    raise exception 'access code must be at least 8 characters' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.web_access_codes (label, code_hash)
    values (coalesce(nullif(trim(p_label), ''), 'Access code'), crypt(trim(p_code), gen_salt('bf', 10)))
    returning id into v_id;
  else
    update public.web_access_codes
       set code_hash = crypt(trim(p_code), gen_salt('bf', 10)),
           label = coalesce(nullif(trim(p_label), ''), label)
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'access code not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

revoke all on function public.web_set_access_code(uuid, text, text) from public, anon;
grant execute on function public.web_set_access_code(uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------- website: unlock
-- Returns the private projects a code reveals, as a JSON array with the same shape as
-- select("*, web_project_photos(*), web_project_sections(*)") on web_projects, or null
-- when the code is wrong, inactive or expired. Throttled: 5 failures per client and
-- 50 failures overall per 15 minutes (the overall cap also covers direct API callers
-- that fake p_client). Returns 'throttled' as an exception (errcode P0429) when over.
create or replace function public.web_unlock_projects(p_code text, p_client text default 'unknown')
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_client text := left(coalesce(nullif(trim(p_client), ''), 'unknown'), 64);
  v_codes uuid[];
  v_result jsonb;
begin
  if (select count(*) from public.web_access_attempts
       where client = v_client and created_at > now() - interval '15 minutes') >= 5
     or (select count(*) from public.web_access_attempts
          where created_at > now() - interval '15 minutes') >= 50 then
    raise exception 'throttled' using errcode = 'P0429';
  end if;

  select array_agg(id) into v_codes
    from public.web_access_codes
   where is_active
     and (expires_at is null or expires_at > now())
     and p_code is not null
     and code_hash = crypt(trim(p_code), code_hash);

  if v_codes is null then
    delete from public.web_access_attempts where created_at < now() - interval '1 day';
    insert into public.web_access_attempts (client) values (v_client);
    return null;
  end if;

  select coalesce(jsonb_agg(row_json order by sort_order, created_at desc), '[]'::jsonb)
    into v_result
    from (
      select p.sort_order, p.created_at,
             to_jsonb(p)
             || jsonb_build_object(
                  'web_project_photos',
                  coalesce((select jsonb_agg(to_jsonb(ph)) from public.web_project_photos ph where ph.project_id = p.id), '[]'::jsonb),
                  'web_project_sections',
                  coalesce((select jsonb_agg(to_jsonb(s)) from public.web_project_sections s where s.project_id = p.id), '[]'::jsonb)
                ) as row_json
        from public.web_projects p
       where p.is_published
         and p.is_private
         and exists (select 1 from public.web_project_access a
                      where a.project_id = p.id and a.code_id = any (v_codes))
    ) t;

  return v_result;
end $$;

revoke all on function public.web_unlock_projects(text, text) from public;
grant execute on function public.web_unlock_projects(text, text) to anon, authenticated, service_role;
