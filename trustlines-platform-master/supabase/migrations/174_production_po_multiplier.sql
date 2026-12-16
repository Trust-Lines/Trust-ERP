-- 174_production_po_multiplier.sql (2026-12-16)
-- Two Production Board columns the Trust System added (Trust-Excel, Nov 25 / Dec 9 2026):
--   • PO / USD   — one PO price per type group, stored on every row of the type (Trust: poUsd).
--   • MULTIPLIER — a manual multiplier per project and type, plus a manual project total.
--                  Sensitive: kept in its own table, never sent with the board's rows.
-- Who sees / edits them: Roles page → Production Board → "PO / USD column" (prod.view_po) and
-- "MULTIPLIER column" (prod.view_multiplier); never tlines_pm. New column + new table only.

ALTER TABLE production_items ADD COLUMN IF NOT EXISTS po_usd NUMERIC(14,2);

CREATE TABLE IF NOT EXISTS production_project_margins (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type_key    TEXT NOT NULL,                 -- 'type:<Type>' (as on the board) or '__TOTAL__'
  value       NUMERIC(9,2),
  updated_by  UUID REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, type_key)
);

-- Read and written only through service-role API routes with their own auth check.
ALTER TABLE production_project_margins ENABLE ROW LEVEL SECURITY;
