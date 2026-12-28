// Design → a design's page → approval boxes (migration 191). Pure — shared by the API and the page.

/**
 * Shelved (GM, 2026-12-28): approval will come with signing the PDF itself. While false the boxes,
 * the tab ticks and the Roles switches are hidden and the API refuses ticks. Data and code stay.
 */
export const DESIGN_APPROVALS_ENABLED = false;

export type DesignApprovalItem = 'plan_layout' | 'estimate' | 'design_proposal' | 'dimension_plan';

/** The folders that carry an approval box, the Roles switch that may tick it, and its label. */
export const DESIGN_APPROVALS: { item: DesignApprovalItem; folder: string; perm: string; label: string; perVersion: boolean }[] = [
  { item: 'plan_layout', folder: '1-Plan Layout', perm: 'sign.design_plan_layout', label: 'Plan Layout', perVersion: false },
  { item: 'estimate', folder: '2-Estimate', perm: 'sign.design_estimate', label: 'Estimate', perVersion: false },
  { item: 'design_proposal', folder: '3-Design proposal', perm: 'sign.design_proposal', label: 'Design Proposal', perVersion: true },
  { item: 'dimension_plan', folder: '4-Dimension Plan', perm: 'sign.design_dimension_plan', label: 'Dimension Plan', perVersion: false },
];

export const approvalForItem = (item: unknown) => DESIGN_APPROVALS.find(a => a.item === item) ?? null;
export const approvalForFolder = (folder: string) => DESIGN_APPROVALS.find(a => a.folder.toLowerCase() === folder.toLowerCase()) ?? null;

export interface DesignApproval {
  item: DesignApprovalItem; version: string; approvedBy: string | null; approvedByName: string | null; approvedAt: string;
}

/** Version folders of a proposal ("v1", "V2 - revised", "Version 3") in order; other folders are not versions. */
export function proposalVersions(folderNames: string[]): string[] {
  return folderNames
    .filter(n => /^(v|version)\s*\d+/i.test(n.trim()))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]) || a.localeCompare(b));
}

/** "approved / needed" for a tab: one box, or for a proposal with V1, V2 … folders one box per version. */
export function approvalStatus(item: DesignApprovalItem, approvals: DesignApproval[], versions: string[]) {
  const mine = approvals.filter(a => a.item === item);
  if (item !== 'design_proposal' || versions.length === 0) return { done: mine.some(a => a.version === '') ? 1 : 0, total: 1 };
  const set = new Set(mine.map(a => a.version.toLowerCase()));
  return { done: versions.filter(v => set.has(v.toLowerCase())).length, total: versions.length };
}
