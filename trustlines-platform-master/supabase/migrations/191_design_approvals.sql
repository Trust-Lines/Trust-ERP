-- 191: Design → a design's page → approval boxes on Plan Layout, Estimate, Design Proposal (one per
-- version folder V1, V2 …) and Dimension Plan. Who may tick each box is a Roles-page switch
-- (sign.design_*; GM until set). A proposal without V1, V2 … folders has one box (version ''). A tick stays when files change afterwards — a new proposal
-- version gets its own box. Un-ticking keeps the row (revoked_*) for the history. Additive.

create table if not exists public.design_approvals (
  id uuid primary key default gen_random_uuid(),
  design_key text not null check (char_length(design_key) between 1 and 60),
  project_id uuid references public.projects(id) on delete set null,
  item text not null check (item in ('plan_layout', 'estimate', 'design_proposal', 'dimension_plan')),
  version text not null default '' check (char_length(version) <= 120),
  folder_path text check (folder_path is null or char_length(folder_path) <= 1000),
  approved_by uuid not null references public.profiles(id),
  approved_at timestamptz not null default now(),
  revoked_by uuid references public.profiles(id),
  revoked_at timestamptz
);

create unique index if not exists design_approvals_active_uidx
  on public.design_approvals (design_key, item, lower(version)) where revoked_at is null;
create index if not exists design_approvals_key_idx on public.design_approvals (design_key);

alter table public.design_approvals enable row level security;
revoke all on public.design_approvals from anon, authenticated;
grant all on public.design_approvals to service_role;

comment on table public.design_approvals is
  'Design page approval boxes (Plan Layout, Estimate, Design Proposal per version, Dimension Plan).';

notify pgrst, 'reload schema';
