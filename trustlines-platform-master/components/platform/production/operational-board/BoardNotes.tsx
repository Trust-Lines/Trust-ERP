'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Modal, ModalClose, ModalContent, modalSecondaryButtonClass } from '@/components/ui/modal';
import type { PItem } from '@/lib/production/boardModel';

// Cell notes (Trust System §10): a note on STATUS (statusNote) and one per price column
// (priceNotes: { pfUsd, pfTl, invoice, invoiceTl }). Right click the cell to add / view / edit /
// delete it; a cell with a note shows a small dot in its top-right corner.

export type NoteField = 'status' | 'pfUsd' | 'pfTl' | 'invoice' | 'invoiceTl';
export const NOTE_LABEL: Record<NoteField, string> = {
  status: 'Status', pfUsd: 'PF/USD', pfTl: 'PF/TL', invoice: 'INV/USD', invoiceTl: 'INV/TL',
};
export const isNoteField = (v: string | undefined): v is NoteField => !!v && v in NOTE_LABEL;

export function noteOf(item: PItem, field: NoteField): string | null {
  const t = field === 'status' ? item.statusNote : item.priceNotes?.[field];
  return t && t.trim() ? t : null;
}

/** The PATCH body that sets (text) or removes (null) one note, keeping the row's other price notes. */
export function noteBody(item: PItem, field: NoteField, text: string | null): Record<string, unknown> {
  const t = text?.trim() || null;
  if (field === 'status') return { status_note: t };
  const next = { ...(item.priceNotes ?? {}) };
  if (t) next[field] = t; else delete next[field];
  return { price_notes: Object.keys(next).length ? next : null };
}

/** The dot on a cell that has a note (success green, the design system's tone). */
export function NoteDot({ text }: { text: string }) {
  return (
    <span aria-label="Has a note" title={text}
      className="pointer-events-auto absolute right-1 top-1 z-[1] size-2 rounded-full bg-success-normal ring-2 ring-ui-page-bg" />
  );
}

export function NoteModal({ title, text, editing: startEditing, canEdit, onSave, onClose }: {
  title: string; text: string | null; editing: boolean; canEdit: boolean;
  onSave: (text: string | null) => Promise<void>; onClose: () => void;
}) {
  const [editing, setEditing] = useState(startEditing && canEdit);
  const [value, setValue] = useState(text ?? '');
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try { await onSave(value.trim() || null); onClose(); } catch { /* the caller shows the error */ } finally { setSaving(false); }
  }
  return (
    <Modal open onOpenChange={o => { if (!o) onClose(); }}>
      <ModalContent size="sm" title={title}
        footer={editing ? <>
          <ModalClose render={<Button variant="secondary" className={modalSecondaryButtonClass} />}>Cancel</ModalClose>
          <Button loading={saving} onClick={() => void save()}>Save Note</Button>
        </> : <>
          <ModalClose render={<Button variant="secondary" className={modalSecondaryButtonClass} />}>Close</ModalClose>
          {canEdit && <Button onClick={() => setEditing(true)}>Edit Note</Button>}
        </>}>
        {editing ? (
          <Textarea autoFocus aria-label="Note" value={value} maxLength={2000} rows={5}
            onChange={e => setValue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save(); }}
            placeholder="Write a note..." />
        ) : (
          <p className="m-0 whitespace-pre-wrap text-[13px] text-ui-body">{text}</p>
        )}
      </ModalContent>
    </Modal>
  );
}
