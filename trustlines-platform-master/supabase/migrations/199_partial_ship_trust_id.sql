-- 199: a partial shipment follows its Trust project when the project is renamed in the Trust System.
--
-- board_partial_shipments (181) remembers the project by its number and its shipped rows by PF code
-- ("pf:BTM-P12P-R-C01"). When the number is changed in Trust (P12P-R → 12P-R, PF codes with it) the
-- shipment lost its card. Now it also keeps the Trust project's id: the trust-sync cron
-- (lib/board/partialShip followTrustRenames) moves an open shipment to the new number and PF codes,
-- with an audit entry. Rows already open get their id from that cron by number. Additive.

alter table public.board_partial_shipments add column if not exists trust_project_id text;

create index if not exists board_partial_shipments_open_trust_idx
  on public.board_partial_shipments (trust_project_id) where closed_at is null;

notify pgrst, 'reload schema';
