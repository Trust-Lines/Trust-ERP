import { NextRequest, NextResponse } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { logAudit } from '@/lib/audit/log';
import { createWebhook, getAuthorizedTeams } from '@/lib/clickup/client';

/* eslint-disable @typescript-eslint/no-explicit-any */

// ClickUp Review → "Live updates" (migration 167).
//   GET   is it connected, when did ClickUp last call, when did the last top-up run
//   POST  connect: register a webhook on the ClickUp workspace pointing at /api/clickup/webhook
//         (ClickUp itself is only read otherwise; this adds one webhook there). Once is enough.
const EVENTS = ['taskCreated', 'taskUpdated', 'taskMoved', 'taskStatusUpdated', 'taskDueDateUpdated', 'taskTagUpdated', 'taskCommentPosted', 'taskCommentUpdated'];
const MISSING = 'Run migration 167_clickup_live_sync.sql in Supabase first.';

export async function GET() {
  const { admin, deny } = await requireApiPage('page.clickup_review');
  if (deny) return deny;
  const [hooks, state] = await Promise.all([
    admin.from('clickup_webhooks').select('id, endpoint, created_at').order('created_at', { ascending: false }),
    admin.from('clickup_sync_state').select('running_since, last_event_at, last_run_at').eq('id', 1).maybeSingle(),
  ]);
  if (hooks.error) return NextResponse.json({ ready: false, error: MISSING });
  return NextResponse.json({ ready: true, webhooks: hooks.data ?? [], state: state.data ?? null });
}

export async function POST(req: NextRequest) {
  const { user, admin, deny } = await requireApiPage('page.clickup_review');
  if (deny) return deny;
  const { data: existing, error: readError } = await admin.from('clickup_webhooks').select('id').limit(1);
  if (readError) return NextResponse.json({ error: MISSING }, { status: 503 });
  if ((existing ?? []).length) return NextResponse.json({ error: 'Live updates are already connected' }, { status: 409 });

  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') || new URL(req.url).origin;
  if (/localhost|127\.0\.0\.1/.test(origin)) return NextResponse.json({ error: 'Connect from the live site — ClickUp can’t reach localhost' }, { status: 400 });
  const endpoint = `${origin}/api/clickup/webhook`;
  try {
    const team = (await getAuthorizedTeams())[0];
    if (!team) return NextResponse.json({ error: 'The ClickUp token sees no workspace' }, { status: 502 });
    const made = await createWebhook(team.id, endpoint, EVENTS);
    const hook = made.webhook ?? (made as any);
    const { error } = await admin.from('clickup_webhooks').insert({ id: hook.id ?? made.id, secret: hook.secret, endpoint, team_id: team.id, created_by: user.id });
    if (error) return NextResponse.json({ error: `Connected in ClickUp but not saved here: ${error.message}` }, { status: 500 });
    await logAudit({ actorId: user.id, action: 'clickup.webhook_connected', resource: 'clickup', newValue: { endpoint, events: EVENTS } });
    return NextResponse.json({ ok: true, endpoint });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not reach ClickUp' }, { status: 502 });
  }
}
