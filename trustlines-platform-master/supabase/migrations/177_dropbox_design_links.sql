-- Dropbox Matching, Design tab: which design folder belongs to which deal (opportunity).
--
-- A person's decision per deal: the folder in the TRUSTLINES team Dropbox (Design/T LINES, or the
-- old Design/Projects TO Orgnaize layout), or "no folder". Only the path is stored — nothing in
-- Dropbox is created, moved or renamed. A design job of the deal uses this folder when it has
-- none of its own (lib/sales/designFolder.ts).
--
-- Service role only (RLS on, no policies): read and written by /api/admin/dropbox-matching.

CREATE TABLE IF NOT EXISTS dropbox_design_links (
  opportunity_id UUID PRIMARY KEY REFERENCES opportunities(id) ON DELETE CASCADE,
  status         TEXT NOT NULL CHECK (status IN ('confirmed', 'no_folder')),
  path           TEXT,
  decided_by     UUID REFERENCES profiles(id) ON DELETE SET NULL,
  decided_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  note           TEXT
);
ALTER TABLE dropbox_design_links ENABLE ROW LEVEL SECURITY;
