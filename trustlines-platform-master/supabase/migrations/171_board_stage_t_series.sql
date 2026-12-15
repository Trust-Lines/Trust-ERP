-- 171: hotel jobs numbered T1, T2 … (ClickUp's T series) can be placed on the dashboard too.
--
-- 166 let board_stage_overrides.project_no hold digits only ("409"), so a T-series project ("T1",
-- written "T 9" in some ClickUp codes and read as "T9" by projectNumber()) could not be given a
-- stage. The check now also takes "T" + digits. Additive: every existing row still passes.
-- Safe to run more than once.

alter table public.board_stage_overrides drop constraint if exists board_stage_overrides_project_no_check;
alter table public.board_stage_overrides
  add constraint board_stage_overrides_project_no_check check (project_no ~ '^([0-9]{1,8}|T[0-9]{1,6})$');

notify pgrst, 'reload schema';
