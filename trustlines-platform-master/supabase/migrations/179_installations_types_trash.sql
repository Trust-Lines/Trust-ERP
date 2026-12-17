-- 179: Installation plan ← dashboard projects (T-Lines PM → Installation).
--
--   types       the Trust System types of the project this installation covers ("MILLWORK",
--               "SHELVING" …). Picked when a project is taken into installation from the
--               dashboard: those types move to the board's Installation step, the rest stay where
--               they are. NULL = the whole project (every row from before this migration).
--   deleted_at  rows are never really deleted from the page: "Delete" puts the row in the
--               page's trash (deleted_at / deleted_by) and it can be restored from there.
--
-- Additive only. RLS stays as in 142 (service-role API routes with their own permission check).

alter table public.installations add column if not exists types text[];
alter table public.installations add column if not exists deleted_at timestamptz;
alter table public.installations add column if not exists deleted_by uuid references public.profiles(id) on delete set null;
