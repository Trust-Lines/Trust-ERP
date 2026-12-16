import { NextRequest, NextResponse } from 'next/server';
import { getDropboxClient, getProjectsDropboxClient, projectsDropboxConfigured } from '@/lib/dropbox/client';
import { createRawAdminClient } from '@/lib/supabase/admin';
import { processDropboxChanges } from '@/lib/dropbox/autoSync';

// Fallback for the Dropbox webhook: reads the same change feed, so a missed / failed webhook call
// is caught up within 10 minutes (.github/workflows/frequent-crons.yml; daily in vercel.json).
export const maxDuration = 300;

async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createRawAdminClient() as any;
    const r = await processDropboxChanges(admin, getDropboxClient(), { budgetMs: 120_000 });
    if (r.status === 'missing_table') return NextResponse.json({ error: 'Migration 146 not applied' }, { status: 503 });
    // The team (projects) Dropbox has no webhook of its own yet: this run keeps it current.
    const projects = projectsDropboxConfigured()
      ? await processDropboxChanges(admin, await getProjectsDropboxClient(), { budgetMs: 120_000, feed: 'projects' })
      : null;
    return NextResponse.json({ ok: true, ...r, projects });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Dropbox sync failed';
    console.error('[dropbox-sync]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
