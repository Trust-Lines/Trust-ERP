// Settings → Task owners (task_owners, migration 185): who handles each kind of work, so My Tasks
// can put a task in front of the right people. A row names groups (roles) and / or people.

export const TASK_OWNERS_KEY = 'edit.task_owners';

export interface TaskOwnerRow { key: string; roles: string[]; userIds: string[]; updatedAt: string | null }

/** The duties that are not a type. Labels as the Settings screen shows them. */
export const FIXED_DUTIES: { key: string; label: string; hint: string }[] = [
  { key: 'sign:t', label: 'T signature', hint: 'PF / PO rows waiting for T to sign (Trust System: WAITING_T_TO_SIGN).' },
  { key: 'hold:t', label: 'Items on HOLD/T', hint: 'Rows the Trust System has on HOLD_T.' },
  { key: 'hold:pm', label: 'Items on HOLD/PM', hint: 'Rows the Trust System has on HOLD_PM.' },
  { key: 'payment', label: 'Waiting for payment', hint: 'Rows the Trust System has on WAITING_PAYMENT.' },
];

export const TYPE_KEY_PREFIX = 'type:';

/** "Millwork " → "MILLWORK" — the Trust System's type names, upper-case. */
export function normType(t: string | null | undefined): string {
  return (t ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
}

const KEY_RE = /^(type:[A-Z0-9 _/&-]{1,40}|sign:t|hold:t|hold:pm|payment)$/;
export function isTaskOwnerKey(key: unknown): key is string {
  return typeof key === 'string' && KEY_RE.test(key);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

/** Table missing (migration 185 not applied yet). */
export function taskOwnersNotReady(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /task_owners/.test(error.message ?? '') && /does not exist|schema cache/.test(error.message ?? '');
}

export const TASK_OWNERS_NOT_READY = { error: 'Task owners aren’t set up yet (migration 185)', notReady: true };
