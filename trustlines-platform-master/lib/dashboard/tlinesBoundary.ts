import { defaultCompanySideForRole } from '@/lib/profile/metadata';

// 2026-12-28: people on the Trust Lines side (Team → company side, else their role's default) never
// get T-Lines data on the dashboard — not the card's T-Lines PM, not the T Lines Tasks, not the
// Potential & Opportunity tabs. It is left out on the server, not only hidden. The general manager
// and the ops manager (management) keep seeing both sides.
const SEES_BOTH = new Set(['general_manager', 'ops_manager']);

export function hidesTlinesData(role: string | null | undefined, companySide: string | null | undefined): boolean {
  if (!role || SEES_BOTH.has(role)) return false;
  return (companySide ?? defaultCompanySideForRole(role)) === 'trust_lines';
}

/** Same rule, reading the viewer's company side. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function viewerHidesTlines(admin: any, userId: string, role: string | null | undefined): Promise<boolean> {
  if (!role || SEES_BOTH.has(role)) return false;
  const { data } = await admin.from('profiles').select('company_side').eq('id', userId).maybeSingle();
  return hidesTlinesData(role, (data as { company_side?: string | null } | null)?.company_side ?? null);
}
