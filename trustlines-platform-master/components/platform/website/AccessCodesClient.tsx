'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { KeyRound, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/components/ui/date-picker';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmModal } from '@/components/ui/modal';
import { HEADING } from '@/components/platform/shared/panelStyles';
import { cn } from '@/lib/utils';
import { codeStatus, type AccessCodeRow } from '@/lib/web-cms/accessCodes';
import { CodeDetailModal, CodeSecretModal, RevealCodeModal, type PrivateProject } from './AccessCodeDialogs';

interface Props {
  initial: AccessCodeRow[];
  privateProjects: PrivateProject[];
  canManage: boolean;
  onCountChange: (n: number) => void;
}

type Dialog =
  | { kind: 'create' }
  | { kind: 'detail' | 'change' | 'delete'; row: AccessCodeRow }
  // The only place the plain code lives after saving: in memory, until this dialog closes.
  | { kind: 'reveal'; label: string; code: string };

const STATUS = {
  active: { label: 'Active', tone: 'success' }, off: { label: 'Off', tone: 'neutral' }, expired: { label: 'Expired', tone: 'warning' },
} as const;
const TH = 'px-3 text-left text-[12px] font-semibold text-ui-text-secondary';
const TD = 'px-3 text-[13px] text-ui-body';

export function AccessCodesClient({ initial, privateProjects, canManage, onCountChange }: Props) {
  const [codes, setCodes] = useState(initial);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const update = (next: AccessCodeRow[]) => { setCodes(next); onCountChange(next.length); };

  async function remove(row: AccessCodeRow) {
    const res = await fetch(`/api/web-cms/access-codes/${row.id}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) {
      const b = await res?.json().catch(() => null);
      toast.error(b?.error ?? 'Could not delete the access code');
      throw new Error('delete failed'); // keeps the confirm dialog open
    }
    update(codes.filter(c => c.id !== row.id));
    toast.success('Access code deleted');
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className={cn('m-0 text-[20px] font-semibold leading-[1.35]', HEADING)}>Access codes</h2>
          <p className="m-0 text-[13px] text-ui-text-secondary">A visitor who types a code on the website&apos;s Projects page sees the private projects linked to it.</p>
        </div>
        {canManage && <Button size="md" onClick={() => setDialog({ kind: 'create' })}><Plus aria-hidden /> New code</Button>}
      </div>

      <div className="overflow-hidden rounded-[8px] border border-ui-divider bg-ui-page-bg">
        {codes.length === 0 ? (
          <EmptyState icon={<KeyRound />} title="No access codes yet" description={canManage ? 'Create one, then choose the private projects it opens.' : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse">
              <thead>
                <tr className="h-[46px] border-b border-ui-divider bg-[var(--ui-table-head-bg,var(--ui-surface))]">
                  <th className={TH}>Label</th><th className={TH}>Status</th><th className={TH}>End date</th>
                  <th className={TH}>Projects</th><th className={TH}>Created</th>
                  <th className={TH}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {codes.map(c => {
                  const status = STATUS[codeStatus(c)];
                  return (
                    <tr key={c.id} className="h-14 border-b border-ui-divider last:border-b-0">
                      <td className={cn(TD, 'break-words font-semibold', HEADING)}>{c.label}</td>
                      <td className={TD}><Badge tone={status.tone} suppressHydrationWarning>{status.label}</Badge></td>
                      <td className={TD} suppressHydrationWarning>{c.expires_at ? formatDate(new Date(c.expires_at)) : 'No end date'}</td>
                      <td className={TD}>{privateProjects.filter(p => c.project_ids.includes(p.id)).length}</td>
                      <td className={TD} suppressHydrationWarning>{formatDate(new Date(c.created_at))}</td>
                      <td className={cn(TD, 'text-right')}>
                        <div className="inline-flex gap-2">
                          <Button variant="outline" onClick={() => setDialog({ kind: 'detail', row: c })} aria-label={`${canManage ? 'Edit' : 'View'} ${c.label}`}>{canManage ? 'Edit' : 'View'}</Button>
                          {canManage && (
                            <>
                              <Button variant="outline" onClick={() => setDialog({ kind: 'change', row: c })} aria-label={`Change code of ${c.label}`}>Change code</Button>
                              <Button variant="outline-destructive" onClick={() => setDialog({ kind: 'delete', row: c })} aria-label={`Delete ${c.label}`}>Delete</Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dialog?.kind === 'create' && (
        <CodeSecretModal
          onClose={close}
          onSaved={(code, label, row) => { if (row) update([row, ...codes]); setDialog({ kind: 'reveal', label, code }); }}
        />
      )}
      {dialog?.kind === 'change' && (
        <CodeSecretModal row={dialog.row} onClose={close} onSaved={(code, label) => setDialog({ kind: 'reveal', label, code })} />
      )}
      {dialog?.kind === 'reveal' && <RevealCodeModal label={dialog.label} code={dialog.code} onClose={close} />}
      {dialog?.kind === 'detail' && (
        <CodeDetailModal
          row={dialog.row} projects={privateProjects} canManage={canManage} onClose={close}
          onSaved={row => { update(codes.map(c => (c.id === row.id ? row : c))); close(); }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmModal
          open onOpenChange={o => { if (!o) close(); }} tone="destructive" confirmLabel="Delete code"
          title={`Delete "${dialog.row.label}"?`}
          warning="The code stops working and its project links are removed. The projects themselves stay."
          onConfirm={() => remove(dialog.row)}
        />
      )}
    </div>
  );
}
