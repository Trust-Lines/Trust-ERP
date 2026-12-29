// Edit Project No (Trust System §11.4) on T-ERP's own data: the project takes a new number and its
// PF codes are rewritten with it ("YSM-440-M01" → "YSM-445-M01"). Codes that don't carry the old
// number (typed by hand) are left alone. T-ERP project numbers are global: the new number must not
// be used by any project, opportunity / potential or Trust project (lib/projects/number.ts).
// Dropbox folders are never renamed (AGENTS.md §4): the project keeps its folder.

/** The project code with its number replaced: "STSE 460" → "STSE 445" (the last run of digits). */
export function codeWithNumber(code: string, next: string): string {
  return /\d+(?!.*\d)/.test(code) ? code.replace(/\d+(?!.*\d)/, next) : `${code} ${next}`.trim();
}

/** A PF code with the project number swapped: the first "-{old}-" becomes "-{next}-". */
export function rewritePfCode(pfCode: string, oldNo: string, next: string): string | null {
  const from = `-${oldNo}-`;
  const i = pfCode.indexOf(from);
  if (i < 0) return null;
  return `${pfCode.slice(0, i)}-${next}-${pfCode.slice(i + from.length)}`;
}

/** The project name when it starts with the project code ("STSE 460 - Cherry Hill"). */
export function nameWithCode(name: string | null, oldCode: string, newCode: string): string | null {
  if (!name) return name;
  const [head, ...rest] = name.split(' - ');
  if (head.trim() !== oldCode.trim()) return name;
  return [newCode, ...rest].join(' - ');
}
