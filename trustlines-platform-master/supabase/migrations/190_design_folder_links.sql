-- 190: Design → Folder matching (/design/folders) — the GM links a project to its folder on the
-- Design server (\\Trust-Supply\Design, mirrored in the team Dropbox) when the number alone does
-- not find it, or marks that it has none. Stored on the project's design record; nothing on the
-- server is moved or renamed. Additive; safe to run more than once.

alter table public.design_projects add column if not exists dropbox_folder_path text
  check (dropbox_folder_path is null or char_length(dropbox_folder_path) <= 1000);
alter table public.design_projects add column if not exists no_folder boolean not null default false;

comment on column public.design_projects.dropbox_folder_path is
  'Design-server folder chosen in Folder matching (team Dropbox path); overrides the match by number.';
comment on column public.design_projects.no_folder is
  'Folder matching: this design has no folder on the Design server.';

create index if not exists design_projects_folder_idx
  on public.design_projects (lower(dropbox_folder_path)) where dropbox_folder_path is not null and deleted_at is null;

notify pgrst, 'reload schema';
