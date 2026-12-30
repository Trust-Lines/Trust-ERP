-- Trust Stock PF PDFs live in Dropbox (GM 2026-12-30: "\\Trust-Supply\Supply\Production\Production
-- Coordination\2026\2nd Half of the year\TRUST LINES\MILLWORK\STOCK"), not in the Trust System's
-- storage. Each stock line points at its PF PDF there; the page opens it with a temporary link
-- (read only — the app never writes, moves or deletes files in that folder).

ALTER TABLE trust_stock_items ADD COLUMN IF NOT EXISTS pdf_path TEXT;

COMMENT ON COLUMN trust_stock_items.pdf_path IS 'Dropbox path of the PF PDF (team Dropbox, Supply/C-Production/...). Read only.';

-- The three PFs already in the folder (latest version; contents checked against the imported lines).
UPDATE trust_stock_items SET pdf_path = '/TRUSTLINES/TRUST LINES DS/Supply/C-Production/Production Coordination/2026/2nd Half of the year/TRUST LINES/MILLWORK/STOCK/STOCK-TR-02/Production Forms/KYA-STOCK-TR-02-M01.pdf'
 WHERE pf_code = 'KYA-STOCK-TR-02-M01' AND pdf_path IS NULL AND deleted_at IS NULL;
UPDATE trust_stock_items SET pdf_path = '/TRUSTLINES/TRUST LINES DS/Supply/C-Production/Production Coordination/2026/2nd Half of the year/TRUST LINES/MILLWORK/STOCK/STOCK-TR-03/Production Forms/V2/KYA-STOCK-TR-03-M01.pdf'
 WHERE pf_code = 'KYA-STOCK-TR-03-M01' AND pdf_path IS NULL AND deleted_at IS NULL;
UPDATE trust_stock_items SET pdf_path = '/TRUSTLINES/TRUST LINES DS/Supply/C-Production/Production Coordination/2026/2nd Half of the year/TRUST LINES/MILLWORK/STOCK/STOCK-TR-04/Production Forms/V2/STOCK-TR-04-M01.pdf'
 WHERE pf_code = 'KYA-STOCK-TR-04-M01' AND pdf_path IS NULL AND deleted_at IS NULL;
