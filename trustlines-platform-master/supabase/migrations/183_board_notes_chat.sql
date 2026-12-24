-- 183: Card notes become a chat (Dashboard → card pop-up → Notes, board_notes from 182).
--
--   mentions     the people @-mentioned in the note (they get a notification)
--   attachments  files sent with it: [{ "path", "name", "size" }] — the files live in the archive
--                Dropbox under /Project Notes/<branch folder>/<project number>/ (add-only, never
--                overwritten or deleted)
--
-- A note may now be only files: body may be empty. Additive.

alter table public.board_notes add column if not exists mentions uuid[] not null default '{}';
alter table public.board_notes add column if not exists attachments jsonb not null default '[]'::jsonb;

alter table public.board_notes drop constraint if exists board_notes_body_check;
alter table public.board_notes add constraint board_notes_body_check check (char_length(body) <= 4000);
