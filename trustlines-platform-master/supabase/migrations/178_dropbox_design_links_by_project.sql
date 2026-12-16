-- Dropbox Matching, Design tab: the search is driven by the Trust projects (code + name, e.g.
-- "STSE 460 - Bowdon, …"), not by sales deals. 177 keyed the decision by opportunity; it held no
-- rows when this was written, so it is recreated keyed by project.
--
-- A person's decision per project: its design folder in the TRUSTLINES team Dropbox (Design/T LINES,
-- or the old Design/Projects TO Orgnaize layout), or "no folder". Only the path is stored — nothing
-- in Dropbox is created, moved or renamed. A design job of the project uses this folder when it has
-- none of its own (lib/sales/designFolder.ts).
--
-- Service role only (RLS on, no policies): read and written by /api/admin/dropbox-matching.

DROP TABLE IF EXISTS dropbox_design_links;

CREATE TABLE dropbox_design_links (
  project_id  UUID PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  status      TEXT NOT NULL CHECK (status IN ('confirmed', 'no_folder')),
  path        TEXT,
  decided_by  UUID REFERENCES profiles(id) ON DELETE SET NULL,
  decided_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  note        TEXT
);
ALTER TABLE dropbox_design_links ENABLE ROW LEVEL SECURITY;
