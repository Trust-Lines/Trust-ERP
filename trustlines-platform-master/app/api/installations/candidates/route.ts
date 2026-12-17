import { NextResponse } from 'next/server';
import { requireInstallations } from '@/lib/installations/access';
import { loadCandidates } from '@/lib/installations/fromBoard';

/* eslint-disable @typescript-eslint/no-explicit-any */

// T-Lines PM → Installation → "Add from projects": the dashboard's projects that still have a type
// not at installation, with their Trust types. Only for people who may edit the plan.
export async function GET() {
  const { admin, canEdit, deny } = await requireInstallations();
  if (deny) return deny;
  if (!canEdit) return NextResponse.json({ error: 'You can’t edit the installation plan' }, { status: 403 });
  const { data } = await admin.from('installations').select('*').limit(5000);
  const rows = ((data ?? []) as any[]).filter(r => !r.deleted_at);
  const { candidates, error } = await loadCandidates(rows);
  if (error && !candidates.length) return NextResponse.json({ error: `The dashboard’s projects can’t be read: ${error}` }, { status: 502 });
  return NextResponse.json({ candidates });
}
