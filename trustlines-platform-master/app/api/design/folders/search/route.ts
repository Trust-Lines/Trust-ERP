import { NextRequest, NextResponse } from 'next/server';
import { requireDesignFolders } from '@/lib/design/projectsApi';
import { DESIGN_FALLBACK_ROOTS, DESIGN_MAIN_ROOTS } from '@/lib/dropbox/folderScan';
import { isCandidateFolder } from '@/lib/design/folderMatch';

// Folder matching → Search the Design server: folder names (from the Dropbox scan) containing the text.
export async function GET(req: NextRequest) {
  const { admin, deny } = await requireDesignFolders();
  if (deny) return deny;
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ folders: [] });
  const like = `%${q.replace(/[%_\\]/g, m => `\\${m}`)}%`;
  const roots = [...DESIGN_MAIN_ROOTS, ...DESIGN_FALLBACK_ROOTS].map(r => `path_lower.like."${r.toLowerCase().replace(/[",()]/g, '')}/%"`).join(',');
  const { data, error } = await admin.from('dropbox_folder_index').select('path_display')
    .ilike('name', like).or(roots).order('path_lower').limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const folders = ((data ?? []) as { path_display: string }[]).map(r => r.path_display).filter(isCandidateFolder).slice(0, 40);
  return NextResponse.json({ folders });
}
