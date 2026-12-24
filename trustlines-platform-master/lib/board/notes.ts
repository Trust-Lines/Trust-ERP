// Card notes (board_notes, migrations 182 + 183) — the browser-safe part. Notes are keyed like the
// archive (archiveKey): "no:<number>" for every card of a project number, else "<kind>:<id>".

export interface BoardNoteFile { name: string; size: number; image: boolean }

export interface BoardNote {
  id: string;
  body: string;
  author: string;
  authorId: string | null;
  createdAt: string;
  /** The people @-mentioned in it, by name (shown highlighted in the text). */
  mentionNames: string[];
  files: BoardNoteFile[];
  /** The viewer wrote it (or is the general manager). */
  canDelete: boolean;
}

export const NOTE_KEY_RE = /^(no:[0-9A-Z]{1,10}|[a-z_]{1,30}:[0-9A-Za-z-]{1,80})$/;

export const NOTES_NOT_READY = { error: 'Notes aren’t set up yet (migrations 182 and 183)', notReady: true };

export function notesNotReady(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || error.code === '42703'
    || /board_notes.*(does not exist|schema cache)/.test(error.message ?? ''));
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|heic|heif|svg)$/i;
export const isImageName = (name: string) => IMAGE_EXT.test(name);

/** Where a card's chat files go in the archive Dropbox: one folder per project number, by branch. */
export function notesFolder(key: string, branchFolder: string): string {
  const leaf = key.startsWith('no:') ? key.slice(3) : key.replace(':', ' ');
  return `/Project Notes/${branchFolder || 'Other'}/${leaf}`;
}
