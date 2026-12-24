-- 184: close what the public (anon) key could reach.
--
-- Found 2026-12-24 by probing the live API with only the public anon key (the one shipped to every
-- browser), no sign-in:
--   * profiles was readable by anyone: every staff member's name, email, role and, for three people,
--     their signature image (signature_base64). The repo never enabled RLS on profiles, and Supabase
--     grants anon/authenticated full table privileges by default, so the same key could most likely
--     also UPDATE it (e.g. set someone's role) — every RLS policy trusts profiles.role.
--   * set_global_next_number / reserve_global_number (SECURITY DEFINER) were callable by anyone:
--     functions are EXECUTE for PUBLIC unless revoked, and 0xx only added grants. Anyone could reset
--     or burn project numbers. peek_global_number answered an anon call (measured).
--
-- Every write to profiles and every call of these functions in the app goes through the service
-- role (API routes / server code), which bypasses RLS and grants — so the app keeps working.
-- Pages that read profiles with the signed-in user's session keep reading them (policy below).
-- Additive and safe to run more than once.

-- ── profiles ─────────────────────────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;

revoke all on public.profiles from anon;
-- Signed-in users read (names in pickers, own role); nobody writes from the browser.
revoke insert, update, delete, truncate on public.profiles from authenticated;
grant select on public.profiles to authenticated;

drop policy if exists "profiles_select_signed_in" on public.profiles;
create policy "profiles_select_signed_in" on public.profiles
  for select to authenticated using (true);

-- The guards on sees_all_projects / dashboard_only (156, 168) skipped calls without auth.uid()
-- (anon). With the grants above anon can't update at all; keep them as they are.

-- ── number counter and other server-only functions ──────────────────────────────────────────
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('set_global_next_number', 'reserve_global_number', 'peek_global_number',
                        'increment_rate_limit', 'create_document_approval')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    raise notice 'server-only now: %', f.sig;
  end loop;

  -- generate_project_code is called with the user's session (api/projects/generate-code): signed-in only.
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'generate_project_code'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;

-- ── any other table still without RLS: no anon access ───────────────────────────────────────
-- The website's own tables (web_*) are read with the anon key on purpose and have RLS + policies;
-- they are left alone. Signed-in access to these tables is not changed here (the app may read
-- them with the user's session); the notices list them so they can be reviewed one by one.
do $$
declare r record;
begin
  for r in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
      and c.relname not like 'web\_%'
  loop
    execute format('revoke all on public.%I from anon', r.relname);
    raise notice 'RLS is off on %, anon access removed', r.relname;
  end loop;
end $$;
