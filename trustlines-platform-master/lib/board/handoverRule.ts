// Which board moves hand a project to Trust Lines (open it in the Trust System). Pure — the board
// asks before such a move (a project opened there is not removed by moving the card back), and the
// stage API opens it only when the move was confirmed.

/** Stages that mean "handed to Trust Lines". Later ones are where older jobs get placed — no new Trust project for those. */
export const HANDOVER_STAGES = new Set(['finalization', 'technical']);

/** Does moving a card from `from` to `to` open the project in the Trust System? */
export function opensInTrust(to: string | null | undefined, from: string | null | undefined): boolean {
  return !!to && HANDOVER_STAGES.has(to) && (from === 'opportunity' || from === 'active_opportunity' || from == null || from === 'none');
}

/** The question the board asks before such a move. */
export function trustOpenWarning(projectNo: string | null | undefined, stageLabel: string): string {
  const no = projectNo ? `#${projectNo}` : 'This project';
  return `${no} → ${stageLabel}\n\nThis opens ${no} as a project in the Trust System — Trust Lines will see it and start working on it.\n\nMoving the card back later does NOT remove it from the Trust System.\n\nMove it?`;
}
