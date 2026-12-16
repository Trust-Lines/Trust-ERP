// Production Board → MULTIPLIER (migration 174): keys of production_project_margins.

/** The project's manual total (TOTAL row). */
export const MULTIPLIER_TOTAL_KEY = '__TOTAL__';

/** A type group's key — the type as the board shows it (Trust System: "type:<name>"). */
export const multiplierKey = (type: string) => `type:${type}`;

/** "1.74" → "1.74X"; empty stays empty. */
export function formatMultiplier(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '';
  return `${Number(v.toFixed(2))}X`;
}

/** PO / USD is one price per type group: the first non-empty, non-zero value of its rows. */
export function typePoUsd(values: (number | string | null | undefined)[]): number | null {
  for (const v of values) {
    const n = v == null || v === '' ? NaN : Number(v);
    if (Number.isFinite(n) && n !== 0) return n;
  }
  return null;
}
