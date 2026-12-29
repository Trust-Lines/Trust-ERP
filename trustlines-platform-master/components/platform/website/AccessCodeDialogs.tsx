'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Copy, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { InlineNotice } from '@/components/ui/inline-notice';
import { Input } from '@/components/ui/input';
import { Modal, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import { MIN_CODE_LENGTH, generateAccessCode, type AccessCodeRow } from '@/lib/web-cms/accessCodes';

export interface PrivateProject { id: string; title: string; location: string; is_published: boolean }

async function send(url: string, method: string, body: unknown): Promise<{ accessCode?: AccessCodeRow | null; refreshed?: boolean } | null> {
  try {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const b = await res.json().catch(() => ({}));
    if (res.ok) return b;
    toast.error(b.error ?? 'Could not save');
  } catch {
    toast.error('Could not reach the server');
  }
  return null;
}

/** New code (no row: asks for a label too) or a replacement for an existing one. */
export function CodeSecretModal({ row, onClose, onSaved }: {
  row?: AccessCodeRow;
  onClose: () => void;
  onSaved: (code: string, label: string, created?: AccessCodeRow | null) => void;
}) {
  const [label, setLabel] = useState('');
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const ready = code.trim().length >= MIN_CODE_LENGTH && (!!row || !!label.trim());

  async function save() {
    if (!ready || saving) return;
    setSaving(true);
    const plain = code.trim();
    const b = row
      ? await send(`/api/web-cms/access-codes/${row.id}/code`, 'PUT', { code: plain })
      : await send('/api/web-cms/access-codes', 'POST', { label: label.trim(), code: plain });
    setSaving(false);
    if (b) onSaved(plain, row?.label ?? label.trim(), b.accessCode);
  }

  return (
    <Modal open onOpenChange={o => { if (!o && !saving) onClose(); }}>
      <ModalContent
        title={row ? 'Change code' : 'New access code'}
        description={row ? `The current code of "${row.label}" stops working as soon as you save.` : undefined}
        footer={(
          <>
            <Button variant="secondary" className={modalSecondaryButtonClass} disabled={saving} onClick={onClose}>Cancel</Button>
            <Button loading={saving} disabled={!ready} onClick={save}>{row ? 'Change code' : 'Create code'}</Button>
          </>
        )}
      >
        <div className="flex flex-col gap-4" onKeyDown={e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) void save(); }}>
          {!row && (
            <Field label="Label" variant="form" hint="Only shown here, e.g. the client's name.">
              {id => <Input id={id} value={label} maxLength={80} autoComplete="off" placeholder="Prince Market group" onChange={e => setLabel(e.target.value)} />}
            </Field>
          )}
          <Field label="Code" variant="form" hint={`At least ${MIN_CODE_LENGTH} characters. Upper and lower case matter.`}>
            {id => (
              <div className="flex gap-2">
                <Input id={id} value={code} maxLength={72} autoComplete="off" autoCapitalize="none" spellCheck={false} className="flex-1 font-mono" onChange={e => setCode(e.target.value)} />
                <Button variant="outline" onClick={() => setCode(generateAccessCode())}><RefreshCw aria-hidden /> Generate</Button>
              </div>
            )}
          </Field>
        </div>
      </ModalContent>
    </Modal>
  );
}

/** Shows a just-saved code once. Only "Done" closes it, so a stray click or Esc can't lose the code. */
export function RevealCodeModal({ label, code, onClose }: { label: string; code: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      toast.error('Could not copy. Select the code and copy it by hand.');
    }
  }

  return (
    <Modal open>
      <ModalContent title="Code saved" description={label} showClose={false} footer={<Button onClick={onClose}>Done</Button>}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 select-all break-all rounded-[6px] border border-ui-divider bg-ui-surface px-3 py-2 font-mono text-[16px] text-ui-heading">{code}</code>
            <Button variant="outline" size="md" onClick={copy}><Copy aria-hidden /> <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span></Button>
          </div>
          <InlineNotice tone="error" role="alert">
            <div>
              <strong className="block" lang="tr">Bu şifre tekrar gösterilemez, sadece değiştirilebilir.</strong>
              This code can&apos;t be shown again, only changed.
            </div>
          </InlineNotice>
        </div>
      </ModalContent>
    </Modal>
  );
}

const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);

/** Label, on/off, end date and the private projects the code opens. Read-only without canManage. */
export function CodeDetailModal({ row, projects, canManage, onClose, onSaved }: {
  row: AccessCodeRow;
  projects: PrivateProject[];
  canManage: boolean;
  onClose: () => void;
  onSaved: (row: AccessCodeRow) => void;
}) {
  const [label, setLabel] = useState(row.label);
  const [active, setActive] = useState(row.is_active);
  const [expires, setExpires] = useState<Date | null>(row.expires_at ? new Date(row.expires_at) : null);
  const [picked, setPicked] = useState(() => projects.filter(p => row.project_ids.includes(p.id)).map(p => p.id));
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const b = await send(`/api/web-cms/access-codes/${row.id}`, 'PATCH', {
      label, is_active: active, expires_at: expires?.toISOString() ?? null, projectIds: picked,
    });
    setSaving(false);
    if (!b?.accessCode) return;
    toast.success(b.refreshed ? 'Saved — website refreshed' : 'Saved — website updates within a minute');
    onSaved(b.accessCode);
  }

  return (
    <Modal open onOpenChange={o => { if (!o && !saving) onClose(); }}>
      <ModalContent
        title={canManage ? 'Edit access code' : 'Access code'}
        footer={(
          <>
            <Button variant="secondary" className={modalSecondaryButtonClass} disabled={saving} onClick={onClose}>{canManage ? 'Cancel' : 'Close'}</Button>
            {canManage && <Button loading={saving} disabled={!label.trim()} onClick={save}>Save</Button>}
          </>
        )}
      >
        <div className="flex flex-col gap-4">
          <Field label="Label" variant="form">
            {id => <Input id={id} value={label} maxLength={80} disabled={!canManage} onChange={e => setLabel(e.target.value)} />}
          </Field>
          <label className="flex items-center gap-2">
            <Checkbox disabled={!canManage} checked={active} onCheckedChange={v => setActive(!!v)} /> Active
          </label>
          <Field label="End date" variant="form" hint="The code works until the end of this day.">
            {id => (
              <div className="flex items-center gap-2">
                <DatePicker id={id} className="w-[160px]" value={expires} disabled={!canManage} placeholder="No end date" onValueChange={d => setExpires(d && endOfDay(d))} />
                {canManage && expires && <Button variant="ghost" onClick={() => setExpires(null)}>Clear</Button>}
              </div>
            )}
          </Field>
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-1.5 p-0 text-[12px] font-medium text-ui-heading">Private projects this code opens</legend>
            {projects.length === 0 ? (
              <p className="m-0 text-[12px] text-ui-text-secondary">No private projects yet. Tick &quot;Private&quot; on a project first.</p>
            ) : (
              <div className="flex max-h-60 flex-col gap-2.5 overflow-y-auto rounded-[6px] border border-ui-divider p-3">
                {projects.map(p => (
                  <label key={p.id} className="flex items-start gap-2">
                    <Checkbox
                      disabled={!canManage} checked={picked.includes(p.id)}
                      onCheckedChange={v => setPicked(prev => (v ? [...prev, p.id] : prev.filter(x => x !== p.id)))}
                    />
                    <span className="min-w-0 break-words">
                      {p.title} <span className="text-ui-text-secondary">· {p.location}{p.is_published ? '' : ' · draft, not shown until published'}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        </div>
      </ModalContent>
    </Modal>
  );
}
