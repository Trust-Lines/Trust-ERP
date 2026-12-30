// Which year's project a dashboard card is (board_card_years, migration 198). From the Trust System
// when the card's job is there (its halfYear / halfOfYear); else typed in on the board.

/* eslint-disable @typescript-eslint/no-explicit-any */

export const BOARD_YEAR_KEY = 'edit.board_year';
export type Half = 'FIRST_HALF' | 'SECOND_HALF';
export interface CardPeriod { year: number; half: Half | null; source: 'trust' | 'manual' }

export const HALF_SHORT: Record<Half, string> = { FIRST_HALF: 'H1', SECOND_HALF: 'H2' };
export const NO_YEAR = 'none';

export const isHalf = (v: unknown): v is Half => v === 'FIRST_HALF' || v === 'SECOND_HALF';
export const isYear = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 2020 && v <= 2100;

/** "2026 · H2", "2026". */
export const periodLabel = (p: { year: number; half: Half | null } | null | undefined) =>
  !p ? '' : p.half ? `${p.year} · ${HALF_SHORT[p.half]}` : String(p.year);

/** A Trust project's year and half, when it has them. Pure. */
export function trustPeriod(p: { halfYear?: unknown; halfOfYear?: unknown } | null | undefined): CardPeriod | null {
  const y = typeof p?.halfYear === 'string' ? Number(p.halfYear) : p?.halfYear;
  return isYear(y) ? { year: y, half: isHalf(p?.halfOfYear) ? p!.halfOfYear as Half : null, source: 'trust' } : null;
}

/** The year filter: a card passes when nothing is picked, its year is picked, or it has none and "No year" is. Pure. */
export function yearMatches(picked: Set<string>, period: { year: number } | null | undefined): boolean {
  if (!picked.size) return true;
  return period ? picked.has(String(period.year)) : picked.has(NO_YEAR);
}

/** Years offered when typing one in: two back, two ahead. */
export function yearChoices(today = new Date()): number[] {
  const y = today.getFullYear();
  return [y - 2, y - 1, y, y + 1, y + 2];
}

/** Every typed-in year by card key. Empty before migration 198. */
export async function loadCardYears(admin: any): Promise<Map<string, CardPeriod>> {
  const out = new Map<string, CardPeriod>();
  try {
    const { data, error } = await admin.from('board_card_years').select('item_key, year, half').limit(10000);
    if (error) return out;
    for (const r of (data ?? []) as { item_key: string; year: number; half: string | null }[]) {
      if (isYear(r.year)) out.set(r.item_key, { year: r.year, half: isHalf(r.half) ? r.half : null, source: 'manual' });
    }
  } catch { /* none yet */ }
  return out;
}
