-- Region of a PRIVATE website project (NE / SE / NW / WEST). Visitors without an access code must
-- never learn a region, so a public project cannot hold one: the check below enforces it, and the
-- 193 policies already hide private rows from the public. web_unlock_projects returns the whole
-- project row, so the region reaches the website through it with no function change.
-- Requires 193. Idempotent: safe to run more than once.

alter table public.web_projects
  add column if not exists region text;

alter table public.web_projects drop constraint if exists web_projects_region_check;
alter table public.web_projects add constraint web_projects_region_check
  check (region is null or (is_private and region in ('NE', 'SE', 'NW', 'WEST')));

notify pgrst, 'reload schema';
