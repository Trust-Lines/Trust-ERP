
const pad = (n: number) => String(n).padStart(2, '0');

export function formatDate(value: string | Date | null | undefined, fallback = '—'): string {
  if (!value) return fallback;

  if (typeof value === 'string') {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (dateOnly) {
      const [, y, m, d] = dateOnly;
      return `${d}/${m}/${y}`;
    }
  }

  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;

  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

export function formatDateTime(value: string | Date | null | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return `${formatDate(d)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

// Dates read day / month / year everywhere (GM 2026-12-30: "so they don't get mixed up"). The
// helpers below take what the old toLocaleDateString calls took (a Date, an ISO string or a
// timestamp) and read it in the viewer's time zone, as those calls did; a bare "YYYY-MM-DD" is the
// day as written.
function localDate(value: string | number | Date | null | undefined): Date | null {
  if (value == null || value === '') return null;
  if (typeof value === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 30/12/2026 */
export function formatDay(value: string | number | Date | null | undefined, fallback = '—'): string {
  const d = localDate(value);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : fallback;
}

/** 30/12/2026 14:05 (24-hour) */
export function formatDayTime(value: string | number | Date | null | undefined, fallback = '—'): string {
  const d = localDate(value);
  return d ? `${formatDay(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}` : fallback;
}

/** 30/12 — a day in the current year's context (no year shown). */
export function formatDayMonth(value: string | number | Date | null | undefined, fallback = '—'): string {
  const d = localDate(value);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` : fallback;
}

type DateArg = string | number | Date | null | undefined;
/** Drop-ins for the old `new Intl.DateTimeFormat(…)` constants (their `.format(d)` callers stay). */
export const DMY = { format: (d?: DateArg) => formatDay(d ?? new Date()) };
export const DMY_UTC = { format: (d?: DateArg) => formatDate(typeof d === 'number' ? new Date(d) : (d ?? new Date())) };
export const DMY_TIME = { format: (d?: DateArg) => formatDayTime(d ?? new Date()) };
export const DM = { format: (d?: DateArg) => formatDayMonth(d ?? new Date()) };
