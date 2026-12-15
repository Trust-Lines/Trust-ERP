-- 169: data alerts — the system checks its own data and warns the General Manager.
--
-- A daily job (/api/cron/data-alerts, lib/dataAlerts) runs a set of checks over the data we
-- already hold (Sales deals, the board's PM-placed stages, the Trust System, our projects) and
-- keeps one row per problem it finds:
--   check_key    which check found it  (e.g. duplicate_deal_number, placed_without_source)
--   subject_key  what it is about       (e.g. the project number "240")
--   fingerprint  what exactly it saw    (e.g. the deal ids) — a dismissed alert comes back only
--                                       when this changes (a new duplicate appeared)
-- A new (or re-opened) alert sends a bell notification to the General Managers. An alert the
-- check no longer finds is marked resolved. "It's fine" on the Data Alerts page dismisses it.
--
-- Only the service role reads / writes it (the cron job and the GM / Ops API, both with explicit
-- checks), so RLS is on with no policies. Additive; safe to run more than once.

create table if not exists public.data_alerts (
  id            uuid primary key default gen_random_uuid(),
  check_key     text not null check (char_length(check_key) <= 60),
  subject_key   text not null check (char_length(subject_key) <= 120),
  severity      text not null default 'medium' check (severity in ('high', 'medium')),
  title         text not null check (char_length(title) <= 300),
  body          text not null check (char_length(body) <= 4000),
  details       jsonb not null default '[]'::jsonb,
  fingerprint   text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  resolved_at   timestamptz,
  dismissed_at  timestamptz,
  dismissed_by  uuid references public.profiles(id) on delete set null,
  unique (check_key, subject_key)
);

create index if not exists data_alerts_open_idx on public.data_alerts (last_seen_at desc) where resolved_at is null;

alter table public.data_alerts enable row level security;
