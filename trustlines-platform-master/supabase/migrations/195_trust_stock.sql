-- 195 — Trust Stock in T-ERP (GM 2026-12-30: the Trust System closes at new year 2027).
--
-- The Trust System's stock module, copied into T-ERP: stock batches ("STOCK-TR-02"), the PF lines
-- bought into them (vendor, PF, dates, money, payments), the products each PF brought in
-- (ordered / received / target / reorder point) and the pieces taken out for projects.
-- Rows that came from the Trust System keep its id (trust_id) and its whole record (trust_raw), so a
-- repeated import only rewrites what changed there (lib/trust/stockSync.ts).
--
-- Internal cost data (PF amounts, vendor prices): general_manager / ops_manager only; tlines_pm
-- never. The page reads and writes through the service-role API routes (/api/trust-stock).

CREATE TABLE IF NOT EXISTS trust_stock_groups (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL,                 -- "STOCK-TR-02"
  name        TEXT NOT NULL DEFAULT '',
  notes       TEXT,
  trust_id    TEXT,
  trust_raw   JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS trust_stock_groups_trust_id_key ON trust_stock_groups (trust_id) WHERE trust_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS trust_stock_groups_code_key ON trust_stock_groups (lower(code)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS trust_stock_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id         UUID NOT NULL REFERENCES trust_stock_groups(id) ON DELETE CASCADE,
  type             TEXT,                     -- "Millwork", or a custom type's name
  custom_type_code TEXT,
  vendor_id        UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  vendor_label     TEXT,                     -- "KYA - KAYA TEKNIK", kept when no supplier matches
  pf_code          TEXT,
  order_no         TEXT,
  order_type       TEXT,
  pf_sign_status   TEXT NOT NULL DEFAULT 'NOT_SIGNED',
  po_sign_status   TEXT NOT NULL DEFAULT 'NOT_SIGNED',
  status           TEXT,
  std              DATE,
  etd              DATE,
  rtr              DATE,
  rtd              DATE,
  rdy              DATE,
  ftd              DATE,
  snd              DATE,
  pf_usd           NUMERIC(12,2),
  pf_tl            NUMERIC(12,2),
  invoice          NUMERIC(12,2),
  invoice_tl       NUMERIC(12,2),
  paid_usd1        NUMERIC(12,2),
  paid_usd2        NUMERIC(12,2),
  paid_tl1         NUMERIC(12,2),
  paid_tl2         NUMERIC(12,2),
  paid_usd1_date   DATE,
  paid_usd2_date   DATE,
  paid_tl1_date    DATE,
  paid_tl2_date    DATE,
  payment_rule     TEXT,
  not_ordered_usd  NUMERIC(12,2),
  not_ordered_tl   NUMERIC(12,2),
  status_note      TEXT,
  price_notes      JSONB,
  description      TEXT,
  pf_date          DATE,
  pdf_file_name    TEXT,
  trust_id         TEXT,
  trust_raw        JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at       TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS trust_stock_items_trust_id_key ON trust_stock_items (trust_id) WHERE trust_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS trust_stock_items_group_idx ON trust_stock_items (group_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS trust_stock_items_vendor_idx ON trust_stock_items (vendor_id);

CREATE TABLE IF NOT EXISTS trust_stock_products (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id            UUID NOT NULL REFERENCES trust_stock_items(id) ON DELETE CASCADE,
  item_code          TEXT NOT NULL,
  description        TEXT NOT NULL DEFAULT '',
  category           TEXT,
  dimensions         TEXT,                   -- D=32.5" W=40" H=32.75"
  quantity           NUMERIC(12,2) NOT NULL DEFAULT 0,   -- ordered (from the PF)
  received_quantity  NUMERIC(12,2),                       -- null = not verified yet
  received_at        TIMESTAMPTZ,
  target_quantity    NUMERIC(12,2),
  reorder_pct        NUMERIC(5,2),                        -- null = 25 (Trust System default)
  unit_price         NUMERIC(12,2),
  total_price        NUMERIC(12,2),
  currency           TEXT NOT NULL DEFAULT 'USD',
  sort_order         INTEGER NOT NULL DEFAULT 0,
  trust_id           TEXT,
  trust_raw          JSONB,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at         TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS trust_stock_products_trust_id_key ON trust_stock_products (trust_id) WHERE trust_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS trust_stock_products_item_idx ON trust_stock_products (item_id) WHERE deleted_at IS NULL;

-- Pieces taken out for (or returned from / reserved for) a Production Board row.
CREATE TABLE IF NOT EXISTS trust_stock_usages (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          UUID NOT NULL REFERENCES trust_stock_products(id) ON DELETE CASCADE,
  production_item_id  UUID REFERENCES production_items(id) ON DELETE SET NULL,
  kind                TEXT NOT NULL DEFAULT 'TAKEN' CHECK (kind IN ('TAKEN', 'RETURNED', 'RESERVED')),
  quantity            NUMERIC(12,2) NOT NULL,
  note                TEXT,
  taken_by            TEXT,
  project_no          TEXT,                  -- as the Trust System showed it ("409")
  project_name        TEXT,
  project_pf_code     TEXT,
  trust_project_item_id TEXT,
  trust_id            TEXT,
  created_by          UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at          TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS trust_stock_usages_trust_id_key ON trust_stock_usages (trust_id) WHERE trust_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS trust_stock_usages_product_idx ON trust_stock_usages (product_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS trust_stock_usages_item_idx ON trust_stock_usages (production_item_id);

ALTER TABLE trust_stock_groups   ENABLE ROW LEVEL SECURITY;
ALTER TABLE trust_stock_items    ENABLE ROW LEVEL SECURITY;
ALTER TABLE trust_stock_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE trust_stock_usages   ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['trust_stock_groups', 'trust_stock_items', 'trust_stock_products', 'trust_stock_usages'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_select', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN (''general_manager'', ''ops_manager'')))',
      t || '_select', t);
  END LOOP;
END $$;
