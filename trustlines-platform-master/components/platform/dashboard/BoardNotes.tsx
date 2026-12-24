'use client';

import * as React from 'react';
import { FileText, Loader2, MessageSquareText, Paperclip, Send, Trash, X } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, ModalContent, ModalTrigger } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { HEADING } from '@/components/platform/shared/panelStyles';
import { uploadViaLink } from '@/lib/client/designUpload';
import type { BoardNote } from '@/lib/board/notes';

// Dashboard → card pop-up → Notes (board_notes, migrations 182 + 183): the project's chat, like
// ClickUp comments — everyone with the Dashboard reads and writes. @ opens the people list (the
// project's own people first); a mentioned person gets a notification. Files of any size go to the
// archive Dropbox (/Project Notes/<branch>/<number>/). A pop-up, as the card has no room.

const API = '/api/tlines-dashboard/notes';

export interface NotePerson { id: string; name: string }

type Upload = { id: string; name: string; progress: number; path?: string; error?: string };

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmtSize = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?';

/** The @word being typed right before the caret, if any. */
function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s)@([^\s@]{0,40})$/.exec(text.slice(0, caret));
  return m ? { start: caret - m[2]!.length - 1, query: m[2]!.toLowerCase() } : null;
}

/** The note's text with the @mentions in bold. */
function NoteText({ body, names }: { body: string; names: string[] }) {
  if (!names.length) return <>{body}</>;
  const esc = names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  const parts = body.split(new RegExp(`(@(?:${esc.join('|')}))`, 'g'));
  return <>{parts.map((p, i) => (i % 2 === 1 ? <strong key={i} className="font-semibold text-[var(--status-t2-fg)]">{p}</strong> : p))}</>;
}

export function BoardNotesButton({ noteKey, title, region, people, projectPeople, startOpen = false }: {
  noteKey: string; title: string; region?: string | null;
  /** Everyone who can be @-mentioned. */
  people: NotePerson[];
  /** This project's people (its PMs): first in the @ list. */
  projectPeople: string[];
  /** Opened from a notification link (?note=…). */
  startOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(startOpen);
  const [notes, setNotes] = React.useState<BoardNote[] | null>(null);
  const [meId, setMeId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState('');
  const [mentions, setMentions] = React.useState<NotePerson[]>([]);
  const [uploads, setUploads] = React.useState<Upload[]>([]);
  const [sending, setSending] = React.useState(false);
  const [picker, setPicker] = React.useState<{ start: number; query: string; index: number } | null>(null);
  const boxRef = React.useRef<HTMLTextAreaElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const endRef = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`${API}?key=${encodeURIComponent(noteKey)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setError(json.error ?? 'Could not load the notes'); setNotes([]); return; }
      setNotes(json.notes ?? []);
      setMeId(json.meId ?? null);
    } catch {
      setError('Could not load the notes'); setNotes([]);
    }
  }, [noteKey]);
  // The count on the button: read once when the card opens.
  React.useEffect(() => { void load(); }, [load]);
  // Newest message in view, like a chat.
  React.useEffect(() => { if (open) endRef.current?.scrollIntoView({ block: 'end' }); }, [open, notes]);

  // The @ list: this project's people first, then everyone, filtered by what was typed.
  const choices = React.useMemo(() => {
    if (!picker) return [];
    const mine = new Set(projectPeople);
    return people
      .filter(p => !picker.query || p.name.toLowerCase().split(/\s+/).some(w => w.startsWith(picker.query)) || p.name.toLowerCase().includes(picker.query))
      .sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)) || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [picker, people, projectPeople]);

  function onType(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setDraft(e.target.value);
    const q = mentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length);
    setPicker(q ? { ...q, index: 0 } : null);
  }

  function pickPerson(p: NotePerson) {
    if (!picker) return;
    const caret = boxRef.current?.selectionStart ?? draft.length;
    const next = `${draft.slice(0, picker.start)}@${p.name} ${draft.slice(caret)}`;
    setDraft(next);
    setMentions(m => (m.some(x => x.id === p.id) ? m : [...m, p]));
    setPicker(null);
    const at = picker.start + p.name.length + 2;
    requestAnimationFrame(() => { boxRef.current?.focus(); boxRef.current?.setSelectionRange(at, at); });
  }

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (picker && choices.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setPicker({ ...picker, index: (picker.index + 1) % choices.length }); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setPicker({ ...picker, index: (picker.index - 1 + choices.length) % choices.length }); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickPerson(choices[picker.index]!); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPicker(null); return; }
    }
    // Enter sends, Shift + Enter makes a new line.
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); }
  }

  function addFiles(list: FileList | File[]) {
    for (const file of Array.from(list)) {
      const id = `${Date.now()}-${Math.random()}`;
      setUploads(u => [...u, { id, name: file.name, progress: 0 }]);
      uploadViaLink(API, file, { key: noteKey, region }, { onProgress: f => setUploads(u => u.map(x => (x.id === id ? { ...x, progress: f } : x))) })
        .then(path => setUploads(u => u.map(x => (x.id === id ? { ...x, progress: 1, path } : x))))
        .catch((e: unknown) => setUploads(u => u.map(x => (x.id === id ? { ...x, error: e instanceof Error ? e.message : 'Upload failed' } : x))));
    }
  }

  const uploading = uploads.some(u => !u.path && !u.error);
  const ready = uploads.filter(u => u.path);

  async function send() {
    const body = draft.trim();
    if ((!body && !ready.length) || sending || uploading) return;
    setSending(true);
    try {
      const res = await fetch(API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: noteKey, region, title, body,
          // Only the people still named in the text.
          mentions: mentions.filter(m => body.includes(`@${m.name}`)).map(m => m.id),
          files: ready.map(u => u.path),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(json.error ?? 'Could not send the note'); return; }
      setNotes(n => [...(n ?? []), json.note as BoardNote]);
      setDraft(''); setMentions([]); setUploads([]);
    } catch {
      toast.error('Could not send the note');
    } finally {
      setSending(false);
    }
  }

  async function remove(id: string) {
    const res = await fetch(`${API}?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null);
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
      <ModalContent size="lg" layerClassName="z-[10002]" className="h-[min(760px,calc(100dvh-3rem))]" title={`Notes · ${title}`}
        description="Open to everyone who sees the Dashboard. Type @ to mention someone; files go to the archive Dropbox."
        footer={(
          <div className="relative flex w-full flex-col gap-2"
            onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
            onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } }}>
            {picker && choices.length > 0 && (
              <ul role="listbox" aria-label="Mention someone" className="absolute bottom-full left-0 z-10 m-0 mb-1 w-[280px] list-none overflow-hidden rounded-[6px] border border-solid border-ui-divider bg-ui-surface-elevated p-1 shadow-04">
                {choices.map((p, i) => (
                  <li key={p.id} role="option" aria-selected={i === picker.index}>
                    <button type="button" onMouseDown={e => { e.preventDefault(); pickPerson(p); }}
                      className={`flex w-full cursor-pointer items-center gap-2 rounded-[4px] border-0 px-2 py-1.5 text-left text-[13px] text-ui-body ${i === picker.index ? 'bg-ui-selected-bg' : 'bg-transparent hover:bg-ui-hover-bg'}`}>
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ui-surface text-[10px] font-semibold">{initials(p.name)}</span>
                      <span className="truncate">{p.name}</span>
                      {projectPeople.includes(p.id) && <span className="ml-auto shrink-0 text-[11px] text-ui-text-secondary">on this project</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {uploads.length > 0 && (
              <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                {uploads.map(u => (
                  <li key={u.id} title={u.error ?? u.name}
                    className="flex h-7 max-w-[240px] items-center gap-1.5 rounded-full border border-solid border-ui-divider bg-ui-surface px-2.5 text-[12px]"
                    style={u.error ? { color: 'var(--status-t10-fg)', borderColor: 'var(--status-t10-fg)' } : undefined}>
                    {u.path ? <FileText size={12} aria-hidden /> : u.error ? <X size={12} aria-hidden /> : <Loader2 size={12} className="animate-spin" aria-hidden />}
                    <span className="truncate">{u.name}</span>
                    {!u.path && !u.error && <span className="shrink-0 text-ui-text-secondary">{Math.round(u.progress * 100)}%</span>}
                    {(u.path || u.error) && (
                      <button type="button" aria-label={`Remove ${u.name}`} onClick={() => setUploads(x => x.filter(y => y.id !== u.id))}
                        className="flex shrink-0 cursor-pointer items-center border-0 bg-transparent p-0 text-ui-text-secondary hover:text-ui-body">
                        <X size={12} aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-end gap-2">
              <input ref={fileRef} type="file" multiple hidden onChange={e => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }} />
              <Button type="button" variant="secondary" size="icon" aria-label="Add files" title="Add files (any size)" onClick={() => fileRef.current?.click()}>
                <Paperclip size={16} aria-hidden />
              </Button>
              <textarea ref={boxRef} rows={2} maxLength={4000} value={draft} aria-label="Write a note"
                placeholder="Write a note… @ to mention, Enter to send, Shift + Enter for a new line"
                onChange={onType} onKeyDown={onKey} onBlur={() => setTimeout(() => setPicker(null), 150)}
                onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } }}
                className="min-h-10 flex-1 resize-y rounded-[6px] border border-solid border-ui-input-border bg-ui-input-bg px-3 py-2 text-[13px] text-ui-body outline-none placeholder:text-ui-text-secondary focus-visible:outline-2 focus-visible:outline-ui-focus-ring" />
              <Button type="button" disabled={(!draft.trim() && !ready.length) || sending || uploading} onClick={() => void send()}
                title={uploading ? 'Waiting for the files to finish uploading' : undefined}>
                {sending ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Send size={14} aria-hidden />} Send
              </Button>
            </div>
          </div>
        )}>
        <div className="flex flex-col gap-3">
          {notes === null && (
            <p className="m-0 flex items-center gap-2 text-[13px] text-ui-text-secondary"><Loader2 size={14} className="animate-spin" aria-hidden /> Loading…</p>
          )}
          {error && <p role="alert" className="m-0 text-[13px] font-medium" style={{ color: 'var(--status-t10-fg)' }}>{error}</p>}
          {notes && !error && notes.length === 0 && (
            <EmptyState size="sm" icon={<MessageSquareText />} title="No notes yet" description="Start the conversation — everyone who opens this project sees it." />
          )}
          {notes?.map(n => {
            const mine = !!meId && n.authorId === meId;
            return (
              <article key={n.id} className={`flex max-w-[85%] gap-2 ${mine ? 'flex-row-reverse self-end' : 'self-start'}`}>
                <span aria-hidden className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-ui-surface text-[11px] font-semibold text-ui-body">{initials(n.author)}</span>
                <div className={`flex min-w-0 flex-col gap-1 rounded-[8px] border border-solid p-3 ${mine ? 'border-transparent bg-ui-selected-bg' : 'border-ui-divider bg-ui-surface'}`}>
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
                  {n.body && <p className="m-0 whitespace-pre-wrap break-words text-[13px] text-ui-body"><NoteText body={n.body} names={n.mentionNames} /></p>}
                  {n.files.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {n.files.map((f, i) => {
                        const href = `${API}?file=${n.id}&i=${i}`;
                        return f.image ? (
                          <a key={i} href={href} target="_blank" rel="noreferrer" title={f.name} className="block overflow-hidden rounded-[6px] border border-solid border-ui-divider">
                            {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived Dropbox link */}
                            <img src={href} alt={f.name} loading="lazy" className="block h-28 max-w-[220px] object-cover" />
                          </a>
                        ) : (
                          <a key={i} href={href} target="_blank" rel="noreferrer"
                            className="flex h-8 max-w-[260px] items-center gap-1.5 rounded-[6px] border border-solid border-ui-divider bg-ui-surface-elevated px-2.5 text-[12px] text-ui-body no-underline hover:bg-ui-hover-bg">
                            <FileText size={14} aria-hidden className="shrink-0" />
                            <span className="truncate">{f.name}</span>
                            <span className="shrink-0 text-ui-text-secondary">{fmtSize(f.size)}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          <div ref={endRef} />
        </div>
      </ModalContent>
    </Modal>
  );
}
