-- 192: Design → Folder matching → Archive (GM, 2026-12-28): a project put aside leaves the matching
-- lists and is kept under the Archive tab (Restore brings it back). Its folders will later live in a
-- "TO Archive" folder in Dropbox in the same structure. Nothing in Dropbox changes here. Additive.

alter table public.design_projects add column if not exists archived_at timestamptz;
alter table public.design_projects add column if not exists archived_by uuid references public.profiles(id);

comment on column public.design_projects.archived_at is 'Folder matching: put in the Archive (null = not archived).';

notify pgrst, 'reload schema';
