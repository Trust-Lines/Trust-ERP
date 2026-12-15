import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse, after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTaskFull } from '@/lib/clickup/client';
import { CONTACT_SOURCES, DEAL_SOURCES } from '@/lib/clickup/dailySync';
import { runDataAlertsLogged } from '@/lib/dataAlerts/trigger';
import { runTopUpSoon, syncChangedTask } from '@/lib/clickup/liveSync';

/* eslint-disable @typescript-eslint/no-explicit-any */

export const maxDuration = 300;

// ClickUp calls this when a task is created / changed / commented on (registered from ClickUp
// Review → Connect live updates; migration 167). No session: each call is checked against the
// webhook's secret (X-Signature = HMAC-SHA256 of the raw body). Answers at once; the work runs
// after the response (lib/clickup/liveSync):
//   - a deal already in the app → its fields (unless edited here), comments and files
//   - anything else in our Contacts / Opportunities lists → the top-up runs now (new items)
const LISTS = new Set([...CONTACT_SOURCES, ...DEAL_SOURCES].filter(s => s.kind === 'list').map(s => s.id));

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const admin = createAdminClient() as any;
  const { data: hooks } = await admin.from('clickup_webhooks').select('id, secret').limit(10);
  const signature = req.headers.get('x-signature') ?? '';
  const ok = ((hooks ?? []) as { secret: string }[]).some(h => signed(raw, h.secret, signature));
  if (!ok) return NextResponse.json({ error: 'Bad signature' }, { status: 401 });

  const body = JSON.parse(raw || '{}') as { event?: string; task_id?: string };
  const taskId = typeof body.task_id === 'string' && /^[a-z0-9]{3,20}$/i.test(body.task_id) ? body.task_id : null;
  if (!taskId || body.event === 'taskDeleted') return NextResponse.json({ ok: true });

  after(async () => {
    try {
      const result = await syncChangedTask(admin, taskId);
      if (result !== 'not_ours') return;
      // Not one of our deals yet: only tasks in our lists can be new contacts / deals.
      const task = await getTaskFull(taskId).catch(() => null) as { list?: { id?: string; name?: string } } | null;
      const list = task?.list;
      const ours = !!list && (LISTS.has(String(list.id)) || /opportunit|contact/i.test(list.name ?? ''));
      if (!ours) return;
      const actorEmail = process.env.CLICKUP_IMPORT_ACTOR_EMAIL;
      const { data: actor } = actorEmail
        ? await admin.from('profiles').select('id').ilike('email', actorEmail).maybeSingle()
        : { data: null };
      const actorId = actor?.id ?? (await admin.from('profiles').select('id').eq('role', 'general_manager').eq('is_active', true).limit(1).maybeSingle()).data?.id;
      if (actorId) await runTopUpSoon(admin, actorId);
    } catch (e) {
      console.error('[clickup webhook]', taskId, e instanceof Error ? e.message : e);
    } finally {
      // A deal arrived or changed: check the data again (lib/dataAlerts, at most once a minute).
      await runDataAlertsLogged(admin, 'clickup');
    }
  });
  return NextResponse.json({ ok: true });
}

function signed(raw: string, secret: string, signature: string): boolean {
  const want = createHmac('sha256', secret).update(raw).digest('hex');
  if (signature.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(want));
}
