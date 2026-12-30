'use client';

import { createContext, useContext } from 'react';
import type { ColumnKey } from '@/lib/production/boardModel';
import type { PayGroup } from './payments';

/**
 * Where the board saves and what it shows besides its columns. The Production Board and the
 * Payments page use the defaults; the Trust Stock page (GM 2026-12-30: "the same table") points the
 * same board at /api/trust-stock and shows only the Accounting card.
 */
export interface BoardConfig {
  /** PATCH / DELETE one row. */
  itemUrl: (id: string) => string;
  /** POST a new row ({ projectId, caseId, type, customTypeCode }). */
  itemsUrl: string;
  /** PATCH one row's paid / date / invoice fields (payment cards). */
  paymentUrl: (id: string) => string;
  /** Payment cards to the right, in this order. */
  payGroups: PayGroup[];
  /** Title of the board's own card (payment layout). */
  title: string;
  /** Grand total label (payment layout). */
  grandLabel: string;
  /** Column heading overrides. */
  labels?: Partial<Record<ColumnKey, string>>;
  /** Where column widths are remembered. */
  widthsKey: string;
  emptyTitle: string;
  emptyText: string;
}

export const PRODUCTION_BOARD: BoardConfig = {
  itemUrl: id => `/api/production/items/${id}`,
  itemsUrl: '/api/production/items',
  paymentUrl: id => `/api/payments/items/${id}`,
  payGroups: ['acc', 'tl', 'inv'],
  title: 'Project',
  grandLabel: 'Project\u2019s Total',
  widthsKey: 'production-tracker-widths',
  emptyTitle: 'No production rows yet',
  emptyText: 'Projects with production items will appear here grouped by region.',
};

export const BoardConfigContext = createContext<BoardConfig>(PRODUCTION_BOARD);
export const useBoardConfig = () => useContext(BoardConfigContext);
