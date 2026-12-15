-- 173_sales_products.sql (2026-12-15)
-- Standard products for Sales estimates. A salesperson builds an estimate on the deal window
-- ("Make an estimate") by picking from this list; each pick becomes an estimate line with the
-- product's name, unit and sale price (still editable on the line).
-- Sale prices only — vendor / cost prices stay in catalog_items (Item List generator).
-- Who may add / change products: Roles page → "Manage standard products" (edit.sales_products).
-- New table only. Products are never hard-deleted by the app: "remove" sets is_active = false.

CREATE TABLE IF NOT EXISTS sales_products (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code         TEXT,
  name         TEXT NOT NULL CHECK (length(btrim(name)) > 0),
  description  TEXT,
  category     TEXT,
  unit         TEXT,
  unit_price   NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  currency     TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','TRY','GBP')),
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_by   UUID REFERENCES profiles(id) ON DELETE SET NULL,
  updated_by   UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A product code, when given, is unique (case-insensitive).
CREATE UNIQUE INDEX IF NOT EXISTS sales_products_code_key ON sales_products (lower(code)) WHERE code IS NOT NULL;
CREATE INDEX IF NOT EXISTS sales_products_active_idx ON sales_products (is_active, category, sort_order);

-- Read and written only through service-role API routes with their own auth check.
ALTER TABLE sales_products ENABLE ROW LEVEL SECURITY;
