// Card notes (board_notes, migration 182) — the browser-safe part. Notes are keyed like the
// archive (archiveKey): "no:<number>" for every card of a project number, else "<kind>:<id>".

export interface BoardNote {
  id: string;
  body: string;
  author: string;
  createdAt: string;
  /** The viewer wrote it (or is the general manager). */
  canDelete: boolean;
}

export const NOTE_KEY_RE = /^(no:[0-9A-Z]{1,10}|[a-z_]{1,30}:[0-9A-Za-z-]{1,80})$/;

export const NOTES_NOT_READY = { error: 'Notes aren’t set up yet (migration 182)', notReady: true };

export function notesNotReady(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /board_notes.*(does not exist|schema cache)/.test(error.message ?? ''));
}
