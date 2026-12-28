import { NextRequest, NextResponse } from 'next/server';
import { cachedTemporaryLink } from '@/lib/dropbox/client';
import { resolveInside } from '@/lib/sales/designPaths';
import { dropboxErrorInfo, dropboxErrorMessage, withDropboxRetry } from '@/lib/dropbox/errors';
import { inlineMime } from '@/lib/files/viewKind';
import { requireDesignAccess } from '@/lib/design/projectsApi';
import { designFolderForKey } from '@/lib/design/loadDesignRows';

// The design files viewer: streams one file of the design's server folder inline (PDF, image,
// video, audio, text), like the Supply project's /files/view. Images, video and audio go straight
// to Dropbox's CDN.
export const maxDuration = 300;

export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { admin, deny } = await requireDesignAccess(false);
  if (deny) return deny;
  const { key } = await params;
  const { root } = await designFolderForKey(admin, decodeURIComponent(key));
  if (!root) return NextResponse.json({ error: 'No folder on the Design server for this design' }, { status: 404 });

  const abs = resolveInside(root, req.nextUrl.searchParams.get('path'));
  if (!abs || abs === root) return NextResponse.json({ error: 'Invalid file' }, { status: 400 });
  const name = abs.split('/').pop()!;
  const mime = inlineMime(name);
  if (!mime) return NextResponse.json({ error: 'This file type can’t be shown in the browser' }, { status: 415 });

  try {
    const link = await withDropboxRetry(() => cachedTemporaryLink(abs));
    if (/^(image|video|audio)\//.test(mime) && mime !== 'image/svg+xml') {
      return NextResponse.redirect(link, { status: 302, headers: { 'Cache-Control': 'private, max-age=600' } });
    }
    const range = req.headers.get('range');
    const upstream = await fetch(link, range ? { headers: { Range: range } } : undefined);
    if (!upstream.ok && upstream.status !== 206) return NextResponse.json({ error: `Dropbox: HTTP ${upstream.status}` }, { status: 502 });
    const headers = new Headers({
      'Content-Type': mime,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
    });
    for (const h of ['content-length', 'content-range']) {
      const v = upstream.headers.get(h);
      if (v) headers.set(h, v);
    }
    if (mime === 'image/svg+xml') headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch (e) {
    const info = dropboxErrorInfo(e);
    if (info.notFound) return NextResponse.json({ error: 'This file is not in Dropbox' }, { status: 404 });
    return NextResponse.json({ error: dropboxErrorMessage(e) }, { status: 502 });
  }
}
