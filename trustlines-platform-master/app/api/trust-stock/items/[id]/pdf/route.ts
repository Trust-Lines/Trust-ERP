import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { cachedTemporaryLink } from '@/lib/dropbox/client';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/** View PDF: the stock line's PF PDF in Dropbox (migration 196), opened through a temporary link. */
export async function GET(_req: NextRequest, { params }: Params) {
  const { admin, deny } = await requireTrustStock();
  if (deny) return deny;
  const { id } = await params;
  const { data, error } = await admin.from('trust_stock_items').select('pdf_path').eq('id', id).is('deleted_at', null).maybeSingle();
  if (error) return NextResponse.json({ error: /pdf_path/.test(error.message) ? 'PDF links are not set up yet (migration 196)' : error.message }, { status: error && /pdf_path/.test(error.message) ? 503 : 500 });
  const path = (data as { pdf_path?: string | null } | null)?.pdf_path;
  if (!path) return NextResponse.json({ error: 'No PDF linked to this stock line' }, { status: 404 });
  try {
    return NextResponse.redirect(await cachedTemporaryLink(path), 302);
  } catch {
    return NextResponse.json({ error: 'The PDF was not found in Dropbox' }, { status: 502 });
  }
}
