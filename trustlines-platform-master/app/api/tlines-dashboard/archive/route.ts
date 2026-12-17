import { NextResponse } from 'next/server';
import { ARCHIVE_NOT_READY as NOT_READY, archiveAccess } from '@/lib/board/archiveServer';
import { logAudit } from '@/lib/audit/log';
import { projectNumber } from '@/lib/keyClients/match';
import { ARCHIVE_LIST_COLS, archiveKey, archiveNotReady, type ArchiveRow } from '@/lib/board/archive';

// Dashboard → Archive (board_archive, migration 175).
// GET  — every archived project, newest first (restored ones too, marked).
// POST — { cards, reason? }: archive a card. cards[0] is the card the Archive button was pressed
//        on, the rest are the other cards of the same project number on the board. Everything the
//        board knows about that number is copied into the row's snapshot; nothing is deleted or
//        changed anywhere else — the board just stops showing the project.
// Who: the "Archive dashboard cards" switch (Roles page; GM only until set).

const MAX_CARDS = 30;
const MAX_CARDS_BYTES = 400_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

export async function GET() {
  const { admin, deny } = await archiveAccess();
  if (deny) return deny;
  const { data, error } = await admin.from('board_archive').select(ARCHIVE_LIST_COLS)
    .order('archived_at', { ascending: false }).limit(1000);
  if (error) return archiveNotReady(error) ? NextResponse.json(NOT_READY, { status: 503 }) : failed(error);
  const rows = (data ?? []) as ArchiveRow[];
  const ids = [...new Set(rows.flatMap(r => [r.archived_by, r.restored_by]).filter(Boolean))] as string[];
  const { data: people } = ids.length ? await admin.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const name = new Map(((people ?? []) as { id: string; full_name: string }[]).map(p => [p.id, p.full_name]));
  return NextResponse.json({
    rows: rows.map(r => ({
      ...r,
      archived_by_name: r.archived_by ? name.get(r.archived_by) ?? null : null,
      restored_by_name: r.restored_by ? name.get(r.restored_by) ?? null : null,
    })),
  });
}

export async function POST(req: Request) {
  const { user, admin, deny } = await archiveAccess();
  if (deny) return deny;
  const body = await req.json().catch(() => null) as { cards?: unknown; reason?: unknown } | null;
  const cards = Array.isArray(body?.cards) ? (body!.cards as Any[]).filter(isCard).slice(0, MAX_CARDS) : [];
  if (!cards.length) return NextResponse.json({ error: 'Which card?' }, { status: 400 });
  if (JSON.stringify(cards).length > MAX_CARDS_BYTES) return NextResponse.json({ error: 'Too much card data' }, { status: 413 });
  const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) || null : null;

  const main = cards[0];
  const key = archiveKey(main);
  const no = key.startsWith('no:') ? key.slice(3) : null;
  // Only cards of the same project go in (the browser sends them; a stray one is dropped).
  const sameProject = no ? cards.filter(c => archiveKey(c) === key) : [main];

  let snapshot: Record<string, unknown>;
  try {
    snapshot = await collectSnapshot(admin, no, sameProject);
  } catch (e) {
    console.error('[board archive] snapshot', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not read the project’s data — nothing was archived' }, { status: 500 });
  }

  const { data, error } = await admin.from('board_archive').insert({
    archive_key: key, project_no: no,
    title: String(main.title).slice(0, 300),
    subtitle: typeof main.subtitle === 'string' ? main.subtitle.slice(0, 300) : null,
    region: typeof main.regionCode === 'string' ? main.regionCode.slice(0, 40) : null,
    reason, snapshot, archived_by: user.id,
  }).select('id').single();
  if (error) {
    if (archiveNotReady(error)) return NextResponse.json(NOT_READY, { status: 503 });
    if (error.code === '23505') return NextResponse.json({ error: 'This project is already in the archive' }, { status: 409 });
    return failed(error);
  }
  await logAudit({
    actorId: user.id, action: 'board.archived', resource: `board_archive:${data.id}`,
    newValue: { key, projectNo: no, title: main.title, reason, cards: sameProject.map(c => `${c.kind}:${c.id}`) },
  });
  return NextResponse.json({ ok: true, id: data.id });
}

function isCard(c: Any): boolean {
  return !!c && typeof c === 'object' && typeof c.id === 'string' && typeof c.kind === 'string' && typeof c.title === 'string'
    && c.id.length <= 80 && /^[a-z_]{1,30}$/.test(c.kind);
}

/** Everything the board knows about the project, as it is now. */
async function collectSnapshot(admin: Any, no: string | null, cards: Any[]) {
  const ids = [...new Set(cards.map(c => c.id))];
  const anchor = no ? `no-${no}` : `${cards[0].kind}-${cards[0].id}`;
  const sameNo = (v: unknown) => !!no && projectNumber(String(v ?? '').replace(/^#+\s*/, '')) === no;
  const like = no ? `%${no.replace(/^T/, '')}%` : null;
  const dealIds = cards.filter(c => c.kind === 'opportunity').map(c => c.id);

  const read = async (q: Promise<{ data: unknown; error: { message: string } | null }>) => {
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? []) as Any[];
  };
  const [stage, assignees, tasks, installs, projects, dealsByNo, dealsById] = await Promise.all([
    no ? read(admin.from('board_stage_overrides').select('*').eq('project_no', no)) : [],
    read(admin.from('board_assignees').select('*').in('item_id', ids)),
    read(admin.from('trust_lines_tasks').select('*').eq('anchor', anchor).limit(500)),
    like ? read(admin.from('installations').select('*').ilike('project_no', like).limit(200)) : [],
    like ? read(admin.from('projects').select('id, code, name, site_location, region, service_line, current_stage, current_phase, is_archived, is_draft, deleted_at, tlines_pm_id, trust_project_id, dropbox_root_path, est_delivery_date, closed_deal_date, created_at').ilike('code', like).limit(200)) : [],
    like ? read(admin.from('opportunities').select('*').ilike('external_project_code', like).limit(200)) : [],
    dealIds.length ? read(admin.from('opportunities').select('*').in('id', dealIds)) : [],
  ]);
  const deals = new Map<string, Any>();
  for (const d of [...dealsById, ...dealsByNo.filter(d => sameNo(d.external_project_code))]) deals.set(d.id, d);
  return {
    takenAt: new Date().toISOString(),
    projectNo: no,
    cards,
    stageOverride: stage[0] ?? null,
    assignees,
    tasks,
    installations: installs.filter(i => sameNo(i.project_no) && !i.deleted_at),
    projects: projects.filter(p => sameNo(p.code)),
    deals: [...deals.values()],
  };
}

function failed(error: { message: string }) {
  console.error('[board archive]', error.message);
  return NextResponse.json({ error: 'The archive could not be saved' }, { status: 500 });
}
