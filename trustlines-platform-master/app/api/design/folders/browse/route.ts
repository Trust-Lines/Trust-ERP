import { NextRequest, NextResponse } from 'next/server';
import { dropboxForPath } from '@/lib/dropbox/client';
import { dropboxErrorInfo, dropboxErrorMessage, withDropboxRetry } from '@/lib/dropbox/errors';
import { requireDesignFolders } from '@/lib/design/projectsApi';
import { insideDesignRoots } from '@/lib/design/loadDesignRows';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Folder matching → Preview: what is inside a Design-server folder (team Dropbox), read-only.
export async function GET(req: NextRequest) {
  const { deny } = await requireDesignFolders();
  if (deny) return deny;
  const path = (req.nextUrl.searchParams.get('path') ?? '').replace(/\/+$/, '');
  if (!insideDesignRoots(path)) return NextResponse.json({ error: 'Not a Design server folder' }, { status: 400 });
  try {
    const dbx = await dropboxForPath(path);
    let res = await withDropboxRetry(() => dbx.filesListFolder({ path }));
    const raw: any[] = [...res.result.entries];
    for (let page = 0; res.result.has_more && page < 10; page++) {
      const cursor = res.result.cursor;
      res = await withDropboxRetry(() => dbx.filesListFolderContinue({ cursor }));
      raw.push(...res.result.entries);
    }
    const entries = raw
      .filter(e => e['.tag'] === 'file' || e['.tag'] === 'folder')
      .map(e => ({ name: e.name as string, path: e.path_display as string, tag: e['.tag'] as 'file' | 'folder', size: e['.tag'] === 'file' ? e.size ?? null : null, modified: e['.tag'] === 'file' ? e.server_modified ?? null : null }))
      .sort((a, b) => (a.tag === b.tag ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.tag === 'folder' ? -1 : 1));
    return NextResponse.json({ path, entries });
  } catch (e) {
    const info = dropboxErrorInfo(e);
    if (info.notFound) return NextResponse.json({ error: 'This folder is not in Dropbox any more' }, { status: 404 });
    return NextResponse.json({ error: dropboxErrorMessage(e) }, { status: info.status === 429 ? 503 : 502 });
  }
}
