import { NextResponse } from 'next/server';
import { requireTlinesDashboard } from '@/lib/keyClients/access';
import { logAudit } from '@/lib/audit/log';
import { notifyUsers } from '@/lib/events/notify';
import { dropboxRegionFolder } from '@/lib/regions';
import { fileIn, temporaryLink, uploadTargetIn } from '@/lib/design/dropboxDirect';
import { NOTES_NOT_READY, NOTE_KEY_RE, isImageName, notesFolder, notesNotReady, type BoardNote } from '@/lib/board/notes';

export const dynamic = 'force-dynamic';

// Dashboard → card pop-up → Notes (board_notes, migrations 182 + 183): the project's chat, open to
// everyone with the Dashboard page.
// GET    ?key=no:490                       — the notes, oldest first
// GET    ?file=<note id>&i=<n>             — open the note's n-th file (redirect to a Dropbox link)
// POST   { action:'upload-link', key, region, fileName } — where to upload a file (archive Dropbox,
//        /Project Notes/<branch>/<number>/, add-only). Any size: over 150 MB the browser sends it in
//        chunks with the returned ticket (lib/client/designUpload).
// POST   { key, region, body, mentions[], files[] } — send a note; files are the uploaded paths,
//        checked to be in the card's folder. @-mentioned people get a notification.
// DELETE ?id=<note id>                     — remove a note (its author, or the general manager); kept as a row

const UUID = /^[0-9a-f-]{36}$/i;
const MAX_BODY = 4000;
const MAX_FILES = 30;
const MAX_MENTIONS = 30;

type NoteRow = { id: string; body: string; author_id: string | null; created_at: string; mentions: string[] | null; attachments: { path: string; name: string; size: number }[] | null };

export async function GET(req: Request) {
  const ctx = await requireTlinesDashboard('page.dashboard');
  if (ctx.deny) return ctx.deny;
  const q = new URL(req.url).searchParams;

  const fileOf = q.get('file');
  if (fileOf) {
    if (!UUID.test(fileOf)) return NextResponse.json({ error: 'Which file?' }, { status: 400 });
    const { data: row } = await ctx.admin.from('board_notes').select('attachments').eq('id', fileOf).is('deleted_at', null).maybeSingle();
    const file = ((row?.attachments ?? []) as { path?: string }[])[Number(q.get('i') ?? -1)];
    if (!file?.path) return NextResponse.json({ error: 'File not found' }, { status: 404 });
    try {
      return NextResponse.redirect(await temporaryLink(file.path), 302);
    } catch (e) {
      console.error('[board notes] file link', e instanceof Error ? e.message : e);
      return NextResponse.json({ error: 'Could not open the file in Dropbox' }, { status: 502 });
    }
  }

  const key = q.get('key') ?? '';
  if (!NOTE_KEY_RE.test(key)) return NextResponse.json({ error: 'Which card?' }, { status: 400 });
  const { data, error } = await ctx.admin.from('board_notes')
    .select('id, body, author_id, created_at, mentions, attachments')
    .eq('note_key', key).is('deleted_at', null)
    .order('created_at', { ascending: true }).limit(1000);
  if (error) return notesNotReady(error) ? NextResponse.json(NOTES_NOT_READY, { status: 503 }) : failed(error);
  const rows = (data ?? []) as NoteRow[];
  const ids = [...new Set(rows.flatMap(r => [r.author_id, ...(r.mentions ?? [])]).filter(Boolean))] as string[];
  const { data: people } = ids.length ? await ctx.admin.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const name = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map(p => [p.id, p.full_name ?? 'Unknown']));
  const isGm = ctx.role === 'general_manager';
  const notes: BoardNote[] = rows.map(r => ({
    id: r.id, body: r.body, createdAt: r.created_at, authorId: r.author_id,
    author: r.author_id ? name.get(r.author_id) ?? 'Unknown' : 'Unknown',
    mentionNames: (r.mentions ?? []).map(id => name.get(id)).filter((n): n is string => !!n),
    files: (r.attachments ?? []).map(f => ({ name: f.name, size: f.size, image: isImageName(f.name) })),
    canDelete: isGm || r.author_id === ctx.user.id,
  }));
  return NextResponse.json({ notes, meId: ctx.user.id });
}

export async function POST(req: Request) {
  const ctx = await requireTlinesDashboard('page.dashboard');
  if (ctx.deny) return ctx.deny;
  const input = await req.json().catch(() => null) as Record<string, unknown> | null;
  const key = typeof input?.key === 'string' ? input.key : '';
  if (!NOTE_KEY_RE.test(key)) return NextResponse.json({ error: 'Which card?' }, { status: 400 });
  const folder = notesFolder(key, dropboxRegionFolder(typeof input?.region === 'string' ? input.region : null));

  if (input?.action === 'upload-link') {
    const fileName = typeof input.fileName === 'string' ? input.fileName : '';
    try {
      const target = await uploadTargetIn(folder, fileName);
      if (!target) return NextResponse.json({ error: 'That file has no usable name' }, { status: 400 });
      return NextResponse.json(target);
    } catch (e) {
      console.error('[board notes] upload link', e instanceof Error ? e.message : e);
      return NextResponse.json({ error: 'Could not start the upload to Dropbox' }, { status: 502 });
    }
  }

  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (body.length > MAX_BODY) return NextResponse.json({ error: `A note can be at most ${MAX_BODY} characters` }, { status: 400 });
  const paths = (Array.isArray(input?.files) ? input!.files : []).filter((p): p is string => typeof p === 'string').slice(0, MAX_FILES);
  if (!body && !paths.length) return NextResponse.json({ error: 'Write a note or add a file first' }, { status: 400 });
  // Only files that really are in this card's folder.
  const files = await Promise.all(paths.map(p => fileIn(folder, p)));
  if (files.some(f => !f)) return NextResponse.json({ error: 'An uploaded file was not found — send it again' }, { status: 400 });
  const attachments = files.map(f => ({ path: f!.path, name: f!.name, size: f!.size }));

  const wanted = [...new Set((Array.isArray(input?.mentions) ? input!.mentions : []).filter((m): m is string => typeof m === 'string' && UUID.test(m)))].slice(0, MAX_MENTIONS);
  const { data: found } = wanted.length
    ? await ctx.admin.from('profiles').select('id, full_name').in('id', wanted).eq('is_active', true)
    : { data: [] };
  const mentioned = (found ?? []) as { id: string; full_name: string | null }[];

  const projectNo = key.startsWith('no:') ? key.slice(3) : null;
  const { data, error } = await ctx.admin.from('board_notes')
    .insert({ note_key: key, project_no: projectNo, body, author_id: ctx.user.id, mentions: mentioned.map(m => m.id), attachments })
    .select('id, created_at').single();
  if (error) return notesNotReady(error) ? NextResponse.json(NOTES_NOT_READY, { status: 503 }) : failed(error);

  const { data: me } = await ctx.admin.from('profiles').select('full_name').eq('id', ctx.user.id).maybeSingle();
  const author = (me as { full_name?: string } | null)?.full_name ?? 'Someone';
  const cardTitle = typeof input?.title === 'string' ? input.title.slice(0, 120) : projectNo ? `#${projectNo}` : 'a card';
  await logAudit({
    actorId: ctx.user.id, action: 'board.note_added', resource: `board_notes:${data.id}`,
    newValue: { key, projectNo, body: body.slice(0, 500), mentions: mentioned.map(m => m.id), files: attachments.map(a => a.path) },
  });
  if (mentioned.length) {
    await notifyUsers(ctx.admin, {
      userIds: mentioned.map(m => m.id), actorId: ctx.user.id, projectId: null,
      type: 'board_note_mention',
      title: `${author} mentioned you on ${cardTitle}`,
      body: body ? body.slice(0, 200) : `${attachments.length} file${attachments.length === 1 ? '' : 's'}`,
      link: `/dashboard?note=${encodeURIComponent(key)}`,
    });
  }
  const note: BoardNote = {
    id: data.id, body, createdAt: data.created_at, author, authorId: ctx.user.id,
    mentionNames: mentioned.map(m => m.full_name ?? 'Unknown'),
    files: attachments.map(f => ({ name: f.name, size: f.size, image: isImageName(f.name) })),
    canDelete: true,
  };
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
  // The note's files stay in Dropbox (never deleted by the app).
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
