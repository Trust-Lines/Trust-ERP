import { NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { syncTrustStock } from '@/lib/trust/stockSync';
import { logAudit } from '@/lib/audit/log';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Import (again) from the Trust System: rows changed there are rewritten, T-ERP's own edits kept. */
export async function POST() {
  const { user, admin, deny } = await requireTrustStock('edit');
  if (deny) return deny;
  const report = await syncTrustStock(admin);
  await logAudit({ actorId: user.id, action: 'trust_stock.imported', resource: 'trust_stock', newValue: report });
  if (!report.ok) return NextResponse.json({ error: report.error ?? 'Import failed', report }, { status: 502 });
  return NextResponse.json({ report });
}
