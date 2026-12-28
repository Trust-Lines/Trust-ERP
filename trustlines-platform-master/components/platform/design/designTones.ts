import { CircleCheck, CircleX, Hourglass, Inbox, Loader, Send, type LucideIcon } from 'lucide-react';
import type { DesignStage } from '@/lib/design/designProjects';

// Design stage colours (fg = ink / chip, bg = fill) — the board's Process palette, shared by the
// Design → Projects table and its card.
export const DESIGN_STAGE_TONE: Record<DesignStage, { fg: string; bg: string }> = {
  new_incoming: { fg: 'var(--process-a1-fg)', bg: 'var(--process-a1-bg)' },
  ready_to_start: { fg: 'var(--process-a2-fg)', bg: 'var(--process-a2-bg)' },
  working_on_it: { fg: 'var(--board-finalization-fg)', bg: 'var(--board-finalization-bg)' },
  waiting_client: { fg: 'var(--board-technical-fg)', bg: 'var(--board-technical-bg)' },
  deal_closed: { fg: 'var(--process-a0w-fg)', bg: 'var(--process-a0w-bg)' },
  deal_missed: { fg: 'var(--process-a0l-fg)', bg: 'var(--process-a0l-bg)' },
};

export const DESIGN_STAGE_ICON: Record<DesignStage, LucideIcon> = {
  new_incoming: Inbox, ready_to_start: Hourglass, working_on_it: Loader,
  waiting_client: Send, deal_closed: CircleCheck, deal_missed: CircleX,
};

export const REGION_COLOR: Record<string, string> = { TLINES_NE: '#4A7599', TLINES_SE: '#607D39', TLINES_NW: '#2C64BE', CVW: '#624D46' };
export const REGION_SHORT: Record<string, string> = { TLINES_NE: 'NE', TLINES_SE: 'SE', TLINES_NW: 'NW', CVW: 'W' };
