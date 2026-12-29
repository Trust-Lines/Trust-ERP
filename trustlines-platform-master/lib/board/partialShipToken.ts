import { createHmac } from 'crypto';

// Partial shipped for T-Lines PMs (AGENTS.md §2): they never see PF codes, and a row's key is its PF
// code ("pf:STNE-440-M1"), so they get an opaque token per row instead — a keyed hash of the project
// number and the key, worked out on the server only. The partial-ship route turns tokens back into
// keys by hashing the project's own rows.

const secret = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.CRON_SECRET || 'partial-ship-rows';

/** The token a PF-blind person picks a row by. */
export function rowToken(projectNo: string, key: string): string {
  return `t:${createHmac('sha256', secret()).update(`${projectNo.trim().toUpperCase()}|${key}`).digest('base64url').slice(0, 22)}`;
}

/** Real keys for picked tokens (real keys pass as they are); null when one matches no row. */
export function keysFromPicks(projectNo: string, picks: string[], realKeys: string[]): string[] | null {
  const byToken = new Map(realKeys.map(k => [rowToken(projectNo, k), k]));
  const real = new Set(realKeys);
  const out: string[] = [];
  for (const p of picks) {
    const k = p.startsWith('t:') ? byToken.get(p) : real.has(p) ? p : undefined;
    if (!k) return null;
    out.push(k);
  }
  return [...new Set(out)];
}
