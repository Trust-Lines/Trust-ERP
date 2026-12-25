// Browser-safe constants for Projects → New project (short form) and "Send to Trust".
// The server side lives in lib/projects/quickOpen.ts.

export const PROJECT_OPEN_KEY = 'edit.project_open';
export const PROJECT_TO_TRUST_KEY = 'edit.project_to_trust';

/** The types a project can have — the Trust System's type list (Production board). */
export const QUICK_TYPES = ['Millwork', 'Shelving', 'Image', 'Ceiling', 'Furniture', 'Decoration'];

/** Dashboard → New project: where the new project starts. Only "trust" opens it in the Trust System
 *  (then it shows on the board and in Supply); the others keep it on the T-Lines side, on the board. */
export const START_STAGES = ['opportunity', 'finalization', 'trust'] as const;
export type StartStage = (typeof START_STAGES)[number];
export const START_STAGE_LABEL: Record<StartStage, string> = {
  opportunity: 'Clients Opportunity — T-Lines only',
  finalization: 'Finalization — T-Lines only',
  trust: 'Send to Trust now — Technical / PO + PF',
};
export const isStartStage = (v: unknown): v is StartStage => typeof v === 'string' && (START_STAGES as readonly string[]).includes(v);
