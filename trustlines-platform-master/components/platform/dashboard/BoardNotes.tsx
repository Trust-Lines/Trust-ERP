'use client';

import * as React from 'react';
import { Loader2, MessageSquareText, Send, Trash } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, ModalContent, ModalTrigger } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/ui/empty-state';
import { HEADING } from '@/components/platform/shared/panelStyles';
import type { BoardNote } from '@/lib/board/notes';

// Dashboard → card pop-up → Notes (board_notes, migration 182): open notes on the project, like
// ClickUp comments — everyone with the Dashboard reads and adds them. A pop-up, as the card has no room.

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function BoardNotesButton({ noteKey, title }: { noteKey: string; title: string }) {
  const [open, setOpen] = React.useState(false);
  const [notes, setNotes] = React.useState<BoardNote[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/tlines-dashboard/notes?key=${encodeURIComponent(noteKey)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setError(json.error ?? 'Could not load the notes'); setNotes([]); return; }
      setNotes(json.notes ?? []);
    } catch {
      setError('Could not load the notes'); setNotes([]);
    }
  }, [noteKey]);
  // The count on the button: read once when the card opens.
  React.useEffect(() => { void load(); }, [load]);

  async function add() {
    const body = draft.trim();
    if (!body || saving) return;
    setSaving(true);
    try {
      const res = await fetch('/api/tlines-dashboard/notes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: noteKey, body }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(json.error ?? 'Could not save the note'); return; }
      setNotes(n => [json.note as BoardNote, ...(n ?? [])]);
      setDraft('');
    } catch {
      toast.error('Could not save the note');
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    const res = await fetch(`/api/tlines-dashboard/notes?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null);
    const json = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { toast.error(json.error ?? 'Could not remove the note'); return; }
    setNotes(n => (n ?? []).filter(x => x.id !== id));
  }

  const count = notes?.length ?? 0;
  return (
    <Modal open={open} onOpenChange={o => { setOpen(o); if (o) void load(); }}>
      <ModalTrigger render={(
        <button type="button" className={`flex h-10 items-center gap-2 rounded-[6px] border border-solid border-current pl-5 pr-6 text-[13px] font-medium hover:bg-ui-hover-bg ${HEADING}`} />
      )}>
        <MessageSquareText size={16} aria-hidden /> Notes
        {count > 0 && (
          <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-[var(--color-secondary-700)] px-1 text-[11px] font-semibold text-white">{count}</span>
        )}
      </ModalTrigger>
      <ModalContent size="lg" layerClassName="z-[10002]" title={`Notes · ${title}`}
        description="Open to everyone who sees the Dashboard.">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Textarea rows={3} maxLength={4000} value={draft} aria-label="New note" placeholder="Write a note… (Ctrl + Enter to add)"
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void add(); } }} />
            <Button type="button" className="self-end" disabled={!draft.trim() || saving} onClick={() => void add()}>
              {saving ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Send size={14} aria-hidden />} Add note
            </Button>
          </div>
          <div className="flex flex-col gap-2">
            {notes === null && (
              <p className="m-0 flex items-center gap-2 text-[13px] text-ui-text-secondary"><Loader2 size={14} className="animate-spin" aria-hidden /> Loading…</p>
            )}
            {error && <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--status-t10-fg)' }}>{error}</p>}
            {notes && !error && notes.length === 0 && (
              <EmptyState size="sm" icon={<MessageSquareText />} title="No notes yet" description="The first note you add shows up here for everyone." />
            )}
            {notes?.map(n => (
              <article key={n.id} className="flex flex-col gap-1 rounded-[6px] border border-solid border-ui-divider bg-ui-surface p-3">
                <header className="flex items-center gap-2 text-[12px]">
                  <span className="font-semibold text-ui-body">{n.author}</span>
                  <time dateTime={n.createdAt} className="text-ui-text-secondary">{fmtWhen(n.createdAt)}</time>
                  {n.canDelete && (
                    <button type="button" onClick={() => void remove(n.id)} aria-label="Remove this note" title="Remove this note"
                      className="ml-auto flex size-6 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent text-ui-text-secondary hover:bg-ui-hover-bg hover:text-error-normal">
                      <Trash size={13} aria-hidden />
                    </button>
                  )}
                </header>
                <p className="m-0 whitespace-pre-wrap break-words text-[13px] text-ui-body">{n.body}</p>
              </article>
            ))}
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
}
