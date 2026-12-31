-- 203: several primary contacts, and architects / contractors linked to clients (GM 31/12/2026).
--
--  1. A client may have more than one primary contact (two partners): the one-primary rule
--     (idx_prospect_contacts_one_primary) is replaced by a plain index. The merge stopped on it before
--     ("Your Choice · Prince Patel" + "Your Choice · Ashok Patel" both had one) — nothing had changed.
--  2. crm_merge_prospects takes p_primary: the contacts that are primary after the merge (picked in the
--     merge window; null = leave them as they are). Undo puts every contact's old flag back.
--  3. Architects and contractors (ClickUp business type "architects" / "Contractors") are never merged into
--     a client; they are linked to the clients they work with: prospect_partner_links. A link moves with
--     the client in a merge (prospect_id is in the merge's table list).
-- Replaces the 202 merge function (new signature) and undo. Additive; safe to re-run.

drop index if exists public.idx_prospect_contacts_one_primary;
create index if not exists idx_prospect_contacts_primary on public.prospect_contacts (prospect_id) where is_primary;

create table if not exists public.prospect_partner_links (
  id                   uuid primary key default gen_random_uuid(),
  prospect_id          uuid not null references public.prospects(id) on delete cascade,  -- the client
  partner_prospect_id  uuid not null references public.prospects(id) on delete cascade,  -- the architect / contractor
  role                 text not null default 'architect' check (role in ('architect', 'contractor', 'other')),
  note                 text,
  created_by           uuid references public.profiles(id) on delete set null,
  created_at           timestamptz not null default now(),
  deleted_at           timestamptz,
  check (prospect_id <> partner_prospect_id)
);
create index if not exists prospect_partner_links_client_idx  on public.prospect_partner_links (prospect_id) where deleted_at is null;
create index if not exists prospect_partner_links_partner_idx on public.prospect_partner_links (partner_prospect_id) where deleted_at is null;
alter table public.prospect_partner_links enable row level security;

create or replace function public.crm_prospect_child_tables() returns text[] language sql immutable as $$
  select array['opportunities', 'prospect_potentials', 'prospect_contacts', 'prospect_locations', 'prospect_needs',
               'prospect_files', 'projects', 'campaign_interactions', 'survey_submissions', 'web_leads', 'email_messages',
               'google_calendar_events', 'design_brand_kits', 'key_client_links', 'prospect_partner_links']
$$;

/** Is this prospect an architect / contractor (ClickUp business type)? */
create or replace function public.crm_is_partner(p_id uuid) returns boolean language sql stable as $$
  select exists (select 1 from prospects p, unnest(coalesce(p.business_types, '{}')) b
                  where p.id = p_id and b ~* '(archit|contract)')
$$;

drop function if exists public.crm_merge_prospects(uuid, uuid[], text, uuid, uuid);
drop function if exists public.crm_merge_prospects(uuid, uuid[], text, uuid, jsonb, uuid);

create or replace function public.crm_merge_prospects(
  p_into uuid, p_from uuid[], p_name text, p_brand_id uuid, p_contacts jsonb, p_primary uuid[], p_actor uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_before jsonb := '{}'::jsonb; v_map jsonb; t text; v_entity text; v_name text;
  v_c jsonb; v_cid uuid; v_added uuid[] := '{}';
begin
  if p_into is null or coalesce(array_length(p_from, 1), 0) = 0 then raise exception 'Pick the record to keep and at least one to merge'; end if;
  if p_into = any(p_from) then raise exception 'A record cannot be merged into itself'; end if;
  if not exists (select 1 from prospects where id = p_into and deleted_at is null and merged_into_id is null) then
    raise exception 'The record to keep is missing or already merged'; end if;
  if (select count(*) from prospects where id = any(p_from) and deleted_at is null and merged_into_id is null) <> array_length(p_from, 1) then
    raise exception 'A record to merge is missing or already merged'; end if;
  if exists (select 1 from unnest(p_from || p_into) x where crm_is_partner(x)) then
    raise exception 'Architects and contractors are not merged into a client — link them to it instead'; end if;

  -- Old primary flags of every contact involved, so Undo can put them back.
  if p_primary is not null then
    select coalesce(jsonb_object_agg(id, is_primary), '{}'::jsonb) into v_map
      from prospect_contacts where prospect_id = any(p_from || p_into);
    v_before := v_before || jsonb_build_object('_primary', v_map);
  end if;

  foreach t in array crm_prospect_child_tables() loop
    if t = 'key_client_links' then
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

  if p_primary is not null then
    update prospect_contacts set is_primary = (id = any(p_primary)) where prospect_id = p_into;
  end if;

  -- The people ticked in the merge window become contacts of the kept record.
  for v_c in select * from jsonb_array_elements(coalesce(p_contacts, '[]'::jsonb)) loop
    if nullif(btrim(v_c ->> 'name'), '') is not null then
      insert into prospect_contacts (prospect_id, name, email, phone, role_type, is_primary, notes, created_by)
      values (p_into, btrim(v_c ->> 'name'), nullif(btrim(v_c ->> 'email'), ''), nullif(btrim(v_c ->> 'phone'), ''),
              'owner', coalesce((v_c ->> 'primary')::boolean, false), 'Added when merging client records', p_actor)
      returning id into v_cid;
      v_added := v_added || v_cid;
    end if;
  end loop;
  if array_length(v_added, 1) > 0 then v_before := v_before || jsonb_build_object('_added_contacts', to_jsonb(v_added)); end if;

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
    if m.before ? '_added_contacts' then
      delete from prospect_contacts
       where prospect_id = m.into_id and id in (select (jsonb_array_elements_text(m.before -> '_added_contacts'))::uuid);
    end if;
    if m.before ? '_primary' then
      update prospect_contacts x set is_primary = (b.value #>> '{}')::boolean
        from jsonb_each(m.before -> '_primary') b where x.id = b.key::uuid;
    end if;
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

revoke all on function public.crm_merge_prospects(uuid, uuid[], text, uuid, jsonb, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.crm_merge_prospects(uuid, uuid[], text, uuid, jsonb, uuid[], uuid) to service_role;
revoke all on function public.crm_undo_merge(uuid, uuid) from public, anon, authenticated;
grant execute on function public.crm_undo_merge(uuid, uuid) to service_role;
