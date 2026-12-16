// The dashboard's Archive (board_archive, migration 175): a project the PMs no longer work on
// leaves the board, with everything the board knew about it kept in one row's snapshot.
// Shared by the board page (hides archived cards), the archive API and the card popup.

/** Roles-page switch: archive dashboard cards and see / restore the archive. GM only until set. */
export const BOARD_ARCHIVE_KEY = 'edit.board_archive';

/** What the board hides: every card of the project number, else just this card. */
export function archiveKey(card: { kind: string; id: string; projectNo?: string | null }): string {
  const no = String(card.projectNo ?? '').trim().replace(/^#/, '').toUpperCase();
  return /^[0-9A-Z]{1,10}$/.test(no) ? `no:${no}` : `${card.kind}:${card.id}`;
}

export interface ArchiveRow {
  id: string;
  archive_key: string;
  project_no: string | null;
  title: string;
  subtitle: string | null;
  region: string | null;
  reason: string | null;
  archived_by: string | null;
  archived_at: string;
  restored_by: string | null;
  restored_at: string | null;
}

export const ARCHIVE_LIST_COLS = 'id, archive_key, project_no, title, subtitle, region, reason, archived_by, archived_at, restored_by, restored_at';

/** The table isn't there yet (migration 175 not run). */
export function archiveNotReady(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /board_archive/.test(error.message ?? ''));
}

/** Keys of everything archived now — empty (board unchanged) before migration 175. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadArchivedKeys(admin: any): Promise<Set<string>> {
  const { data, error } = await admin.from('board_archive').select('archive_key').is('restored_at', null).limit(5000);
  if (error) {
    if (!archiveNotReady(error)) console.error('[board archive] could not be read:', error.message);
    return new Set();
  }
  return new Set(((data ?? []) as { archive_key: string }[]).map(r => r.archive_key));
}
