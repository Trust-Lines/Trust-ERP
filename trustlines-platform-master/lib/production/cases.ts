// Production Board → Missing & Extra cases and Direct Orders (Trust System §20, §21), and custom
// type short codes (§6, §11.4). Pure helpers shared by the API and the forms.

export const CASE_TYPES = ['MISSING', 'EXTRA', 'REPLACEMENT'] as const;
export type CaseType = typeof CASE_TYPES[number];
export const CASE_TYPE_CODE: Record<CaseType, string> = { MISSING: 'MS', EXTRA: 'EX', REPLACEMENT: 'RE' };
export const STANDARD_TYPES = ['Millwork', 'Shelving', 'Ceiling', 'Image', 'Furniture', 'Decoration'];

/** "440" + EXTRA + 2 → "440-EX-2". */
export function meCode(baseNo: string, caseType: CaseType, index: number): string {
  return `${baseNo.trim().toUpperCase()}-${CASE_TYPE_CODE[caseType]}-${index}`;
}

/** The next case number for a base project + case type: one past the highest used (trashed too). */
export function nextCaseIndex(used: (number | null | undefined)[]): number {
  return used.reduce<number>((m, n) => Math.max(m, Number(n) || 0), 0) + 1;
}

/** "DO-07" → 7. */
export function doNumber(code: string | null | undefined): number | null {
  const m = String(code ?? '').match(/^\s*DO-?\s*(\d+)\s*$/i);
  return m ? Number(m[1]) : null;
}
/** 8 → "DO-08" (two digits at least, like the existing orders). */
export const doCode = (n: number) => `DO-${String(n).padStart(2, '0')}`;

/** A standard type's canonical name, or null for a custom type. */
export const standardType = (name: string) => STANDARD_TYPES.find(t => t.toLowerCase() === name.trim().toLowerCase()) ?? null;

/**
 * The suggested short code for a new custom type (Trust System createIfNotExists): several words →
 * their initials (at most 3: "SPECIAL LIGHT" → "SL"); one word → its first 3 letters ("LIGHTING" →
 * "LIG"); 3 letters or fewer → as is. The person may change it before saving.
 */
export function suggestTypeCode(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  if (words.length > 1) return words.slice(0, 3).map(w => w[0]).join('');
  return words[0].slice(0, 3);
}

/** A typed short code: letters and digits, upper case, 1–10. Null when it isn't valid. */
export function cleanTypeCode(code: unknown): string | null {
  const c = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length >= 1 && c.length <= 10 ? c : null;
}

/** The type list a case stores (production_cases.types): upper case, like the Trust System. */
export const caseTypeNames = (types: string[]) => types.map(t => t.trim().toUpperCase());
