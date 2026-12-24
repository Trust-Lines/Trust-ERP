-- 186: Supabase Security Advisor follow-up.
--
-- 1. Pin search_path on every flagged function so a caller cannot shadow
--    the tables/functions they use. `extensions` stays on the path so any
--    extension function they call keeps working.
-- 2. Signed-out visitors (anon) can no longer call internal helper
--    functions. Signed-in users keep them: RLS policies call them.
--    web_can_edit() stays callable by anon on purpose — the public web_*
--    read policies call it and it only ever answers "false" for anon.
-- 3. Trigger-only functions (handle_new_user, rls_auto_enable) are not
--    callable through the API by anyone.
-- 4. Two policies were written "to public" (which includes anon):
--    audit_log insert and project_steps all-access. They now apply to
--    signed-in users only; the app's own writes are unaffected.
--
-- Safe to re-run. Every step skips objects that do not exist.

-- 1. search_path
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'update_updated_at', 'generate_project_code', 'handle_new_user',
        'is_internal', 'set_updated_at', 'is_internal_role',
        'reserve_global_number', 'peek_global_number', 'set_global_next_number',
        'increment_rate_limit', 'web_touch_updated_at',
        'web_projects_check_work_types', 'profiles_guard_sees_all',
        'profiles_guard_dashboard_only')
  loop
    execute format('alter function %s set search_path = public, extensions, pg_temp', f.sig);
  end loop;
end $$;

-- 2. helpers used by RLS: signed-in only
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'auth_role', 'auth_sees_all_projects', 'has_lead_task_assigned_to_me',
        'is_internal', 'is_internal_role', 'marketing_pr_can_see_prospect')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;

-- 3. trigger-only functions: nobody through the API
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('handle_new_user', 'rls_auto_enable')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- 4. policies that included anon
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public'
             and tablename = 'audit_log' and policyname = 'internal_insert_audit') then
    alter policy "internal_insert_audit" on public.audit_log to authenticated;
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public'
             and tablename = 'project_steps' and policyname = 'service role full access') then
    alter policy "service role full access" on public.project_steps to authenticated;
  end if;
end $$;
