import { NextRequest, NextResponse } from 'next/server';
import { requireTrustStock } from '@/lib/trustStock/guard';
import { cachedTemporaryLink } from '@/lib/dropbox/client';
import { dropboxErrorInfo, dropboxErrorMessage, withDropboxRetry } from '@/lib/dropbox/errors';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

/**
 * View PDF: the stock line's PF PDF in Dropbox (migration 196), view only (GM 2026-12-30: "no
 * download"). The bytes are streamed through here, inline and not cached; the page draws them on
 * canvases (ProtectedPdf), so no Dropbox link and no PDF toolbar ever reach the browser.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const { admin, deny } = await requireTrustStock();
  if (deny) return deny;
  const { id } = await params;
  const { data, error } = await admin.from('trust_stock_items').select('pdf_path').eq('id', id).is('deleted_at', null).maybeSingle();
  if (error) {
    const missing = /pdf_path/.test(error.message);
    return NextResponse.json({ error: missing ? 'PDF links are not set up yet (migration 196)' : error.message }, { status: missing ? 503 : 500 });
  }
  const path = (data as { pdf_path?: string | null } | null)?.pdf_path;
  if (!path) return NextResponse.json({ error: 'No PDF linked to this stock line' }, { status: 404 });
  try {
    const link = await withDropboxRetry(() => cachedTemporaryLink(path));
    const upstream = await fetch(link);
    if (!upstream.ok) return NextResponse.json({ error: `Dropbox: HTTP ${upstream.status}` }, { status: 502 });
    const headers = new Headers({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    const len = upstream.headers.get('content-length');
    if (len) headers.set('Content-Length', len);
    return new NextResponse(upstream.body, { status: 200, headers });
  } catch (e) {
    if (dropboxErrorInfo(e).notFound) return NextResponse.json({ error: 'The PDF is not in Dropbox' }, { status: 404 });
    return NextResponse.json({ error: dropboxErrorMessage(e) }, { status: 502 });
  }
}
