-- 201: CRM data fixer — one brand list, client merges, all reversible (GM 31/12/2026).
--
-- brands            one row per brand: the official spelling + every other spelling seen (aliases).
-- *.brand_id        opportunities / prospect_potentials / prospects / lead_intake / design_projects point at
--                   it. The old brand text stays and is rewritten to the official spelling, so every page that
--                   still reads the text shows the same name.
-- prospects.merged_into_id / merged_at
--                   a client merged into another one: soft-deleted (hidden everywhere), never purged, and its
--                   rows (deals, contacts, locations, needs, files, projects …) now belong to the kept record.
-- crm_merges        every fix with what it changed (row → old value), so "Undo" puts it back exactly.
--
-- The work runs in two SECURITY DEFINER functions so a merge is all-or-nothing. Only the service role
-- may call them (API routes check the person's Roles-page switch first). Additive only; safe to re-run.

create table if not exists public.brands (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 200),
  aliases     text[] not null default '{}',
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create unique index if not exists brands_name_uq on public.brands (lower(name)) where deleted_at is null;
alter table public.brands enable row level security;

alter table public.opportunities       add column if not exists brand_id uuid references public.brands(id) on delete set null;
alter table public.prospect_potentials add column if not exists brand_id uuid references public.brands(id) on delete set null;
alter table public.prospects           add column if not exists brand_id uuid references public.brands(id) on delete set null;
alter table public.lead_intake         add column if not exists brand_id uuid references public.brands(id) on delete set null;
alter table public.design_projects     add column if not exists brand_id uuid references public.brands(id) on delete set null;
create index if not exists opportunities_brand_id_idx       on public.opportunities (brand_id)       where brand_id is not null;
create index if not exists prospect_potentials_brand_id_idx on public.prospect_potentials (brand_id) where brand_id is not null;
create index if not exists prospects_brand_id_idx           on public.prospects (brand_id)           where brand_id is not null;
create index if not exists lead_intake_brand_id_idx         on public.lead_intake (brand_id)         where brand_id is not null;
create index if not exists design_projects_brand_id_idx     on public.design_projects (brand_id)     where brand_id is not null;

alter table public.prospects add column if not exists merged_into_id uuid references public.prospects(id) on delete set null;
alter table public.prospects add column if not exists merged_at timestamptz;
create index if not exists prospects_merged_into_idx on public.prospects (merged_into_id) where merged_into_id is not null;

create table if not exists public.crm_merges (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('client', 'brand')),
  into_id     uuid not null,                 -- the kept prospect, or the brand
  from_ids    uuid[] not null default '{}',  -- merged prospects (client fixes)
  label       text,                          -- the name chosen
  before      jsonb not null default '{}',   -- {table: {row id: old value}, _target: {...}}
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  undone_at   timestamptz,
  undone_by   uuid references public.profiles(id) on delete set null
);
create index if not exists crm_merges_created_idx on public.crm_merges (created_at desc);
alter table public.crm_merges enable row level security;

-- ── Client merge ────────────────────────────────────────────────────────────────────────────────
-- Every table whose rows belong to a prospect (FK prospect_id → prospects.id).
create or replace function public.crm_prospect_child_tables() returns text[] language sql immutable as $$
  select array['opportunities', 'prospect_potentials', 'prospect_contacts', 'prospect_locations', 'prospect_needs',
               'prospect_files', 'projects', 'campaign_interactions', 'survey_submissions', 'web_leads', 'email_messages',
               'google_calendar_events', 'design_brand_kits', 'key_client_links']
$$;

create or replace function public.crm_merge_prospects(p_into uuid, p_from uuid[], p_name text, p_brand_id uuid, p_actor uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_before jsonb := '{}'::jsonb; v_map jsonb; t text; v_entity text; v_name text;
begin
  if p_into is null or coalesce(array_length(p_from, 1), 0) = 0 then raise exception 'Pick the record to keep and at least one to merge'; end if;
  if p_into = any(p_from) then raise exception 'A record cannot be merged into itself'; end if;
  if not exists (select 1 from prospects where id = p_into and deleted_at is null and merged_into_id is null) then
    raise exception 'The record to keep is missing or already merged'; end if;
  if (select count(*) from prospects where id = any(p_from) and deleted_at is null and merged_into_id is null) <> array_length(p_from, 1) then
    raise exception 'A record to merge is missing or already merged'; end if;

  foreach t in array crm_prospect_child_tables() loop
    if t = 'key_client_links' then
      -- (key_client_id, prospect_id) is unique: a link the kept record already has stays where it is.
      select coalesce(jsonb_object_agg(l.id, l.prospect_id), '{}'::jsonb) into v_map from key_client_links l
       where l.prospect_id = any(p_from)
         and not exists (select 1 from key_client_links k where k.prospect_id = p_into and k.key_client_id = l.key_client_id);
    else
      execute format('select coalesce(jsonb_object_agg(id, prospect_id), ''{}''::jsonb) from %I where prospect_id = any($1)', t)
        into v_map using p_from;
    end if;
    if v_map <> '{}'::jsonb then
      v_before := v_before || jsonb_build_object(t, v_map);
      execute format('update %I set prospect_id = $1 where id in (select (jsonb_object_keys($2))::uuid)', t) using p_into, v_map;
    end if;
  end loop;

  select entity_type, display_name into v_entity, v_name from prospects where id = p_into;
  v_before := v_before || jsonb_build_object('_target', (
    select jsonb_build_object('organization_name', organization_name, 'person_name', person_name, 'brand_id', brand_id)
      from prospects where id = p_into));

  update prospects set merged_into_id = p_into, merged_at = now(), deleted_at = now() where id = any(p_from);
  if nullif(btrim(p_name), '') is not null and btrim(p_name) is distinct from v_name then
    if v_entity = 'person' then update prospects set person_name = btrim(p_name) where id = p_into;
    else update prospects set organization_name = btrim(p_name) where id = p_into; end if;
  end if;
  if p_brand_id is not null then update prospects set brand_id = p_brand_id where id = p_into; end if;

  insert into crm_merges (kind, into_id, from_ids, label, before, created_by)
  values ('client', p_into, p_from, coalesce(nullif(btrim(p_name), ''), v_name), v_before, p_actor)
  returning id into v_id;
  return v_id;
end $$;

-- ── Brand fix: one official spelling on the given rows (and on every row already on that brand) ──
-- p_rows: {"opportunities": [ids], "prospect_potentials": [...], "prospects": [...], "lead_intake": [...], "design_projects": [...]}
-- p_retire: other official brands merged into this one; they are hidden (Undo brings them back).
create or replace function public.crm_set_brand(p_brand_id uuid, p_name text, p_aliases text[], p_rows jsonb, p_retire uuid[], p_actor uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_brand uuid := p_brand_id; v_name text := btrim(p_name); v_before jsonb := '{}'::jsonb; v_map jsonb; v_id uuid;
  t text; c text; v_created boolean := false;
  cols constant jsonb := '{"opportunities":"brand","prospect_potentials":"brand","prospects":"brand_name","lead_intake":"brand","design_projects":"brand"}';
begin
  if v_name is null or v_name = '' then raise exception 'The brand needs a name'; end if;
  -- Retire first, so the kept brand may take the name of one it absorbs.
  if coalesce(array_length(p_retire, 1), 0) > 0 then
    v_before := v_before || jsonb_build_object('_retired', to_jsonb(array(
      select id from brands where id = any(p_retire) and id is distinct from v_brand and deleted_at is null)));
    update brands set deleted_at = now(), updated_at = now()
     where id = any(p_retire) and id is distinct from v_brand and deleted_at is null;
  end if;
  if v_brand is null then
    select id into v_brand from brands where lower(name) = lower(v_name) and deleted_at is null;
  end if;
  if v_brand is null then
    insert into brands (name, aliases, created_by) values (v_name, coalesce(p_aliases, '{}'), p_actor) returning id into v_brand;
    v_created := true;
  else
    if exists (select 1 from brands where lower(name) = lower(v_name) and deleted_at is null and id <> v_brand) then
      raise exception 'Another brand is already called %', v_name; end if;
    v_before := v_before || jsonb_build_object('_brand', (select jsonb_build_object('name', name, 'aliases', aliases) from brands where id = v_brand));
    update brands set name = v_name,
      aliases = (select coalesce(array_agg(distinct a), '{}') from unnest(aliases || coalesce(p_aliases, '{}') || array[name]) a where lower(a) <> lower(v_name)),
      updated_at = now()
    where id = v_brand;
  end if;
  v_before := v_before || jsonb_build_object('_created', v_created);

  for t, c in select key, value #>> '{}' from jsonb_each(cols) loop
    execute format(
      'select coalesce(jsonb_object_agg(id, jsonb_build_object(''text'', %I, ''brand_id'', brand_id)), ''{}''::jsonb) from %I
        where (id in (select (jsonb_array_elements_text(coalesce($1 -> %L, ''[]''::jsonb)))::uuid) or brand_id = $2)
          and (%I is distinct from $3 or brand_id is distinct from $2)', c, t, t, c)
      into v_map using p_rows, v_brand, v_name;
    if v_map <> '{}'::jsonb then
      v_before := v_before || jsonb_build_object(t, v_map);
      execute format('update %I set %I = $1, brand_id = $2 where id in (select (jsonb_object_keys($3))::uuid)', t, c)
        using v_name, v_brand, v_map;
    end if;
  end loop;

  insert into crm_merges (kind, into_id, label, before, created_by) values ('brand', v_brand, v_name, v_before, p_actor)
  returning id into v_id;
  return jsonb_build_object('merge_id', v_id, 'brand_id', v_brand);
end $$;

-- ── Undo a fix: rows go back to exactly what they were (only rows nobody moved again since). ─────
create or replace function public.crm_undo_merge(p_merge uuid, p_actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m crm_merges; t text; c text;
  cols constant jsonb := '{"opportunities":"brand","prospect_potentials":"brand","prospects":"brand_name","lead_intake":"brand","design_projects":"brand"}';
begin
  select * into m from crm_merges where id = p_merge for update;
  if not found then raise exception 'Fix not found'; end if;
  if m.undone_at is not null then raise exception 'This fix was already undone'; end if;

  if m.kind = 'client' then
    foreach t in array crm_prospect_child_tables() loop
      if m.before ? t then
        execute format('update %I x set prospect_id = (b.value #>> ''{}'')::uuid from jsonb_each($1) b
                         where x.id = b.key::uuid and x.prospect_id = $2', t) using m.before -> t, m.into_id;
      end if;
    end loop;
    update prospects set merged_into_id = null, merged_at = null, deleted_at = null
     where id = any(m.from_ids) and merged_into_id = m.into_id;
    if m.before ? '_target' then
      update prospects set organization_name = m.before #>> '{_target,organization_name}',
                           person_name = m.before #>> '{_target,person_name}',
                           brand_id = (m.before #>> '{_target,brand_id}')::uuid
       where id = m.into_id;
    end if;
  else
    for t, c in select key, value #>> '{}' from jsonb_each(cols) loop
      if m.before ? t then
        execute format('update %I x set %I = b.value ->> ''text'', brand_id = (b.value ->> ''brand_id'')::uuid from jsonb_each($1) b
                         where x.id = b.key::uuid and x.brand_id = $2', t, c) using m.before -> t, m.into_id;
      end if;
    end loop;
    if (m.before ->> '_created')::boolean then
      update brands set deleted_at = now() where id = m.into_id
        and not exists (select 1 from opportunities where brand_id = m.into_id)
        and not exists (select 1 from prospect_potentials where brand_id = m.into_id)
        and not exists (select 1 from prospects where brand_id = m.into_id);
    end if;
    if m.before ? '_retired' then
      update brands set deleted_at = null, updated_at = now()
       where id in (select (jsonb_array_elements_text(m.before -> '_retired'))::uuid);
    end if;
    if not coalesce((m.before ->> '_created')::boolean, false) and m.before ? '_brand' then
      update brands set name = m.before #>> '{_brand,name}',
        aliases = (select coalesce(array_agg(a), '{}') from jsonb_array_elements_text(m.before #> '{_brand,aliases}') a),
        updated_at = now() where id = m.into_id;
    end if;
  end if;

  update crm_merges set undone_at = now(), undone_by = p_actor where id = p_merge;
end $$;

revoke all on function public.crm_merge_prospects(uuid, uuid[], text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.crm_set_brand(uuid, text, text[], jsonb, uuid[], uuid) from public, anon, authenticated;
revoke all on function public.crm_undo_merge(uuid, uuid) from public, anon, authenticated;
grant execute on function public.crm_merge_prospects(uuid, uuid[], text, uuid, uuid) to service_role;
grant execute on function public.crm_set_brand(uuid, text, text[], jsonb, uuid[], uuid) to service_role;
grant execute on function public.crm_undo_merge(uuid, uuid) to service_role;
