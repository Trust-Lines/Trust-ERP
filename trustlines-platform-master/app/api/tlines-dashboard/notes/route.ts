import { NextResponse } from 'next/server';
import { requireTlinesDashboard } from '@/lib/keyClients/access';
import { logAudit } from '@/lib/audit/log';
import { NOTES_NOT_READY, NOTE_KEY_RE, notesNotReady, type BoardNote } from '@/lib/board/notes';

export const dynamic = 'force-dynamic';

// Dashboard → card pop-up → Notes (board_notes, migration 182). Open notes, like ClickUp comments.
// GET    ?key=no:490            — the project's notes, newest first
// POST   { key, body }          — add a note
// DELETE ?id=<note id>          — remove a note (its author, or the general manager); kept as a row
// Who: everyone with the Dashboard page.

const UUID = /^[0-9a-f-]{36}$/i;
const MAX_BODY = 4000;

export async function GET(req: Request) {
  const ctx = await requireTlinesDashboard('page.dashboard');
  if (ctx.deny) return ctx.deny;
  const key = new URL(req.url).searchParams.get('key') ?? '';
  if (!NOTE_KEY_RE.test(key)) return NextResponse.json({ error: 'Which card?' }, { status: 400 });
  const { data, error } = await ctx.admin.from('board_notes')
    .select('id, body, author_id, created_at')
    .eq('note_key', key).is('deleted_at', null)
    .order('created_at', { ascending: false }).limit(500);
  if (error) return notesNotReady(error) ? NextResponse.json(NOTES_NOT_READY, { status: 503 }) : failed(error);
  const rows = (data ?? []) as { id: string; body: string; author_id: string | null; created_at: string }[];
  const ids = [...new Set(rows.map(r => r.author_id).filter(Boolean))] as string[];
  const { data: people } = ids.length ? await ctx.admin.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const name = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map(p => [p.id, p.full_name]));
  const isGm = ctx.role === 'general_manager';
  const notes: BoardNote[] = rows.map(r => ({
    id: r.id, body: r.body, createdAt: r.created_at,
    author: r.author_id ? name.get(r.author_id) ?? 'Unknown' : 'Unknown',
    canDelete: isGm || r.author_id === ctx.user.id,
  }));
  return NextResponse.json({ notes });
}

export async function POST(req: Request) {
  const ctx = await requireTlinesDashboard('page.dashboard');
  if (ctx.deny) return ctx.deny;
  const input = await req.json().catch(() => null) as { key?: unknown; body?: unknown } | null;
  const key = typeof input?.key === 'string' ? input.key : '';
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (!NOTE_KEY_RE.test(key)) return NextResponse.json({ error: 'Which card?' }, { status: 400 });
  if (!body) return NextResponse.json({ error: 'Write a note first' }, { status: 400 });
  if (body.length > MAX_BODY) return NextResponse.json({ error: `A note can be at most ${MAX_BODY} characters` }, { status: 400 });
  const projectNo = key.startsWith('no:') ? key.slice(3) : null;
  const { data, error } = await ctx.admin.from('board_notes')
    .insert({ note_key: key, project_no: projectNo, body, author_id: ctx.user.id })
    .select('id, created_at').single();
  if (error) return notesNotReady(error) ? NextResponse.json(NOTES_NOT_READY, { status: 503 }) : failed(error);
  await logAudit({
    actorId: ctx.user.id, action: 'board.note_added', resource: `board_notes:${data.id}`,
    newValue: { key, projectNo, body: body.slice(0, 500) },
  });
  const { data: me } = await ctx.admin.from('profiles').select('full_name').eq('id', ctx.user.id).maybeSingle();
  const note: BoardNote = { id: data.id, body, createdAt: data.created_at, author: (me as { full_name?: string } | null)?.full_name ?? 'You', canDelete: true };
  return NextResponse.json({ note });
}

export async function DELETE(req: Request) {
  const ctx = await requireTlinesDashboard('page.dashboard');
  if (ctx.deny) return ctx.deny;
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!UUID.test(id)) return NextResponse.json({ error: 'Which note?' }, { status: 400 });
  const { data: row, error: readError } = await ctx.admin.from('board_notes')
    .select('id, note_key, body, author_id, deleted_at').eq('id', id).maybeSingle();
  if (readError) return notesNotReady(readError) ? NextResponse.json(NOTES_NOT_READY, { status: 503 }) : failed(readError);
  if (!row) return NextResponse.json({ error: 'Note not found' }, { status: 404 });
  if (row.author_id !== ctx.user.id && ctx.role !== 'general_manager') {
    return NextResponse.json({ error: 'Only the person who wrote it can remove a note' }, { status: 403 });
  }
  if (row.deleted_at) return NextResponse.json({ ok: true });
  const { error } = await ctx.admin.from('board_notes')
    .update({ deleted_at: new Date().toISOString(), deleted_by: ctx.user.id }).eq('id', id).is('deleted_at', null);
  if (error) return failed(error);
  await logAudit({
    actorId: ctx.user.id, action: 'board.note_removed', resource: `board_notes:${id}`,
    oldValue: { key: row.note_key, body: String(row.body).slice(0, 500) },
  });
  return NextResponse.json({ ok: true });
}

function failed(error: { message?: string }) {
  console.error('[board notes]', error.message);
  return NextResponse.json({ error: 'Could not save the note — try again' }, { status: 500 });
}
