-- 203: merging clients whose records each have a primary contact (GM 31/12/2026).
-- The merge stopped on idx_prospect_contacts_one_primary (one primary contact per client): "Your Choice ·
-- Prince Patel" and "Your Choice · Ashok Patel" both had one. Now the kept record's primary stays primary
-- (or, if it has none, the first incoming one), the other incoming primaries move as normal contacts, and
-- Undo makes them primary again. Same signatures as 202 — only the bodies change. Safe to re-run.

create or replace function public.crm_merge_prospects(p_into uuid, p_from uuid[], p_name text, p_brand_id uuid, p_contacts jsonb, p_actor uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_before jsonb := '{}'::jsonb; v_map jsonb; t text; v_entity text; v_name text;
  v_c jsonb; v_cid uuid; v_added uuid[] := '{}'; v_demoted uuid[];
begin
  if p_into is null or coalesce(array_length(p_from, 1), 0) = 0 then raise exception 'Pick the record to keep and at least one to merge'; end if;
  if p_into = any(p_from) then raise exception 'A record cannot be merged into itself'; end if;
  if not exists (select 1 from prospects where id = p_into and deleted_at is null and merged_into_id is null) then
    raise exception 'The record to keep is missing or already merged'; end if;
  if (select count(*) from prospects where id = any(p_from) and deleted_at is null and merged_into_id is null) <> array_length(p_from, 1) then
    raise exception 'A record to merge is missing or already merged'; end if;

  -- One primary contact per client (idx_prospect_contacts_one_primary): the kept record's primary stays;
  -- if it has none, the first incoming primary takes its place; every other incoming primary becomes a
  -- normal contact. Undo makes them primary again.
  select coalesce(array_agg(id order by created_at, id), '{}') into v_demoted
    from prospect_contacts where prospect_id = any(p_from) and is_primary;
  if not exists (select 1 from prospect_contacts where prospect_id = p_into and is_primary) then
    v_demoted := v_demoted[2:];
  end if;
  if coalesce(array_length(v_demoted, 1), 0) > 0 then
    update prospect_contacts set is_primary = false where id = any(v_demoted);
    v_before := v_before || jsonb_build_object('_demoted', to_jsonb(v_demoted));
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

  -- The people chosen in the merge window become contacts of the kept record (never primary).
  for v_c in select * from jsonb_array_elements(coalesce(p_contacts, '[]'::jsonb)) loop
    if nullif(btrim(v_c ->> 'name'), '') is not null then
      insert into prospect_contacts (prospect_id, name, email, phone, role_type, is_primary, notes, created_by)
      values (p_into, btrim(v_c ->> 'name'), nullif(btrim(v_c ->> 'email'), ''), nullif(btrim(v_c ->> 'phone'), ''),
              'owner', false, 'Added when merging client records', p_actor)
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

-- Undo: as in 201, plus the contacts the merge added are removed again.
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
    if m.before ? '_demoted' then
      update prospect_contacts pc set is_primary = true
       where pc.id in (select (jsonb_array_elements_text(m.before -> '_demoted'))::uuid)
         and not exists (select 1 from prospect_contacts o where o.prospect_id = pc.prospect_id and o.is_primary and o.id <> pc.id);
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

revoke all on function public.crm_merge_prospects(uuid, uuid[], text, uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.crm_merge_prospects(uuid, uuid[], text, uuid, jsonb, uuid) to service_role;
revoke all on function public.crm_undo_merge(uuid, uuid) from public, anon, authenticated;
grant execute on function public.crm_undo_merge(uuid, uuid) to service_role;
