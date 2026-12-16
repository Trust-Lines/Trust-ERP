import { NextResponse } from 'next/server';
import { ARCHIVE_NOT_READY, archiveAccess } from '@/lib/board/archiveServer';
import { archiveNotReady } from '@/lib/board/archive';
import { logAudit } from '@/lib/audit/log';

// Dashboard → Archive → one project.
// GET   — the row with its full snapshot (everything kept when it was archived).
// PATCH — { restore: true }: the project goes back on the board. The row stays as history.
// Who: the "Archive dashboard cards" switch (Roles page; GM only until set).

const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin, deny } = await archiveAccess();
  if (deny) return deny;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data, error } = await admin.from('board_archive').select('*').eq('id', id).maybeSingle();
  if (error) return archiveNotReady(error) ? NextResponse.json(ARCHIVE_NOT_READY, { status: 503 }) : failed(error);
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ row: data });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, admin, deny } = await archiveAccess();
  if (deny) return deny;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => null) as { restore?: unknown } | null;
  if (body?.restore !== true) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });

  const { data, error } = await admin.from('board_archive')
    .update({ restored_at: new Date().toISOString(), restored_by: user.id })
    .eq('id', id).is('restored_at', null).select('id, archive_key, title').maybeSingle();
  if (error) return archiveNotReady(error) ? NextResponse.json(ARCHIVE_NOT_READY, { status: 503 }) : failed(error);
  if (!data) return NextResponse.json({ error: 'Already back on the board' }, { status: 409 });
  await logAudit({ actorId: user.id, action: 'board.restored', resource: `board_archive:${id}`, newValue: { key: data.archive_key, title: data.title } });
  return NextResponse.json({ ok: true });
}

function failed(error: { message: string }) {
  console.error('[board archive]', error.message);
  return NextResponse.json({ error: 'The archive could not be read' }, { status: 500 });
}
