'use client';

import { Fragment } from 'react';
import { cn } from '@/lib/utils';
import { ColumnResizer } from '@/components/ui/column-resize';
import { COLUMN_LABELS, type ColumnKey } from '@/lib/production/boardModel';
import { FROZEN, HEAD_H, LABELS } from './boardStyles';
import { GAP_W, Gap, PROJECT_CARD, TITLE_H, edge, groupCols, payCols, payGroupsOf, startsGroup } from './payments';
import { useBoardConfig } from './boardConfig';

/** Column widths: the board's columns, then (Payments) a gap before each card and its columns. */
export function BoardColGroup({ cols, width, payments }: { cols: ColumnKey[]; width: (c: ColumnKey) => number; payments: boolean }) {
  const pay = payCols(useBoardConfig().payGroups);
  return (
    <colgroup>
      {cols.map(c => <col key={c} style={{ width: width(c) }} />)}
      {payments && pay.map((c, i) => <Fragment key={c.key}>{startsGroup(pay, i) && <col style={{ width: GAP_W }} />}<col style={{ width: c.w }} /></Fragment>)}
    </colgroup>
  );
}

/** Sticky header: (Payments) the cards' title bars, then the column headings with resize handles. */
export function BoardHead({ cols, typeLeft, payments, onResize, onFit }: {
  cols: ColumnKey[]; typeLeft: number; payments: boolean;
  onResize: (col: ColumnKey, e: React.PointerEvent) => void; onFit: (col: ColumnKey) => void;
}) {
  const config = useBoardConfig();
  const pay = payCols(config.payGroups);
  const label = (col: ColumnKey) => config.labels?.[col] ?? LABELS[col] ?? COLUMN_LABELS[col];
  return (
    <thead>
      {payments && (
        <tr>
          <th colSpan={FROZEN} aria-hidden className="sticky left-0 top-0 z-40 rounded-tl-[8px] border-y border-l border-ui-divider p-0"
            style={{ height: TITLE_H, ...PROJECT_CARD.title }} />
          <th colSpan={cols.length - FROZEN} className="sticky top-0 z-30 rounded-tr-[8px] border-y border-r border-ui-divider p-2 text-center text-[20px] font-semibold"
            style={{ height: TITLE_H, ...PROJECT_CARD.title }}>
            {config.title}
          </th>
          {payGroupsOf(config.payGroups).map(g => (
            <Fragment key={g.group}>
              <Gap th />
              <th colSpan={groupCols(g.group).length} className="sticky top-0 z-20 rounded-tl-[8px] rounded-tr-[8px] border border-ui-divider p-2 text-center text-[20px] font-semibold whitespace-nowrap"
                style={{ height: TITLE_H, ...g.tone.title }}>
                {g.title}
              </th>
            </Fragment>
          ))}
        </tr>
      )}
      <tr>
        {cols.map(col => (
          <th key={col} className={cn('sticky z-20 whitespace-nowrap border-b border-r border-ui-divider px-2 text-left text-[12px] font-semibold leading-[1.4]',
            !payments && 'top-0 bg-ui-surface text-ui-body', col === 'projectNo' && 'left-0 z-30', col === 'type' && 'z-30', payments && col === 'projectNo' && 'border-l')}
            style={{ height: HEAD_H, top: payments ? TITLE_H : 0, ...(payments ? PROJECT_CARD.head : {}), ...(col === 'type' ? { left: typeLeft } : {}) }}>
            <ColumnResizer label={label(col)} onResize={e => onResize(col, e)} onFit={() => onFit(col)} />
            {label(col)}
          </th>
        ))}
        {payments && pay.map((c, i) => (
          <Fragment key={c.key}>
            {startsGroup(pay, i) && <th aria-hidden className="sticky z-20 border-0 bg-ui-page-bg p-0" style={{ top: TITLE_H }} />}
            <th className={cn('sticky z-20 whitespace-nowrap border-b border-b-ui-divider px-3 text-left text-[12px] font-semibold leading-[1.4]', edge(pay, i))}
              style={{ top: TITLE_H, height: HEAD_H, ...payGroupsOf([c.group])[0].tone.head }}>
              {c.label}
            </th>
          </Fragment>
        ))}
      </tr>
    </thead>
  );
}
