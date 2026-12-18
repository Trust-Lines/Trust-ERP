// ClickUp → CRM, everything, no duplicates (2026-12-18).
//
// For every task in the ClickUp lists the app imports (Contacts NE/SE/NW/West, Opportunities
// NE/SE/NW/W — closed, archived and subtasks included) this brings into the CRM what is not there yet:
//   - every comment and every reply: deals → need_notes, contacts → prospect_contact_notes, with the
//     comment's picture as the note's image;
//   - every task / comment attachment → the archive Dropbox, in the agreed Marketing layout:
//       deals     /Marketing/T Lines <R> Projects/_Opportunities/<title> - <id8>/
//       contacts  /Marketing/T Lines <R> Projects/_Prospects/<name> - <id8>/
//     listed in need_files / prospect_files. A file the app already lists whose Dropbox copy is gone
//     (the four region folders were deleted on 2026-10-30) is uploaded again into that folder and
//     its row keeps (or gets) the path, so the old rows work again;
//   - a subtask goes to its parent's record (its description becomes a note, its name prefixes its
//     notes so you can tell "Follow up notes" from "Type Selection").
// Tasks with no record in the app are only listed in the report — no contact or deal is created.
//
// ClickUp is only read. Dropbox is add-only: never overwrite, move or delete. Dry run unless --write.
// Every row written is logged (--log) so the run can be undone; one audit_log entry sums it up.
//
// Usage: tsx scripts/clickup-full-pull.mts --cache <dir> --log <file> [--write] [--env <.env.local>]
//          [--only deals|contacts] [--limit N]

import { readFileSync, existsSync, mkdirSync, writeFileSync, appendFileSync } from 'fs';
import { join } from 'path';
import { createClient } from '@supabase/supabase-js';
import { Dropbox } from 'dropbox';

/* eslint-disable @typescript-eslint/no-explicit-any */

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const WRITE = process.argv.includes('--write');
const ONLY = arg('only') as 'deals' | 'contacts' | undefined;
const LIMIT = Number(arg('limit') ?? 0) || Infinity;
const CACHE = arg('cache');
const LOG = arg('log');
if (!CACHE || !LOG) { console.error('Usage: --cache <dir> --log <file> [--write] [--env <file>]'); process.exit(1); }
mkdirSync(CACHE, { recursive: true });

const envFile = arg('env') ?? '.env.local';
if (existsSync(envFile)) {
  for (const l of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    if (!l.includes('=') || l.trim().startsWith('#')) continue;
    const i = l.indexOf('=');
    const k = l.slice(0, i).trim();
    if (!process.env[k]) process.env[k] = l.slice(i + 1).trim().replace(/^"|"$/g, '');
  }
}
const TOKEN = process.env.CLICKUP_API_TOKEN;
if (!TOKEN) { console.error('CLICKUP_API_TOKEN is not set.'); process.exit(1); }

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!) as any;
const ns = process.env.DROPBOX_ROOT_NAMESPACE_ID?.trim();
const dbx = new Dropbox({
  clientId: process.env.DROPBOX_APP_KEY!, clientSecret: process.env.DROPBOX_APP_SECRET!,
  refreshToken: process.env.DROPBOX_REFRESH_TOKEN!, fetch: globalThis.fetch.bind(globalThis),
  ...(ns ? { pathRoot: JSON.stringify({ '.tag': 'root', root: ns }) } : {}),
});

// ── The agreed layout (lib/regions, lib/marketing/needFiles + prospectFiles) ─────────────────────
const REGION_SHORT: Record<string, string> = { TLINES_NE: 'NE', TLINES_SE: 'SE', TLINES_NW: 'NW', CVW: 'CVW' };
const regionFolder = (r: string | null) => (r && REGION_SHORT[r] ? `T Lines ${REGION_SHORT[r]} Projects` : 'Unassigned');
const needFolder = (n: Need) => `/Marketing/${regionFolder(n.region)}/_Opportunities/${(n.title || 'Opportunity').replace(/[/\\]/g, '_').trim()} - ${n.id.slice(0, 8)}`;
const prospectFolder = (p: Prospect) => `/Marketing/${regionFolder(p.region)}/_Prospects/${(p.display_name || 'Prospect').replace(/[/\\]/g, '_').trim()} - ${p.id.slice(0, 8)}`;
const sanitize = (name: string) => (name || 'upload').replace(/[/\\]/g, '_').replace(/\.{2,}/g, '.').replace(/^\.+/, '').trim() || 'upload';

const SOURCES: { id: string; kind: 'deals' | 'contacts'; label: string }[] = [
  { id: '901509135417', kind: 'contacts', label: 'Contacts NE' },
  { id: '901519728494', kind: 'contacts', label: 'Contacts SE' },
  { id: '901520164564', kind: 'contacts', label: 'Contacts NW' },
  { id: '901521038479', kind: 'contacts', label: 'Contacts West (Tlines)' },
  { id: '901521260903', kind: 'contacts', label: 'Contacts West (CVWTLINES)' },
  { id: '901502417489', kind: 'deals', label: 'Opportunities NE' },
  { id: '901521558768', kind: 'deals', label: 'Opportunities SE' },
  { id: '901521515967', kind: 'deals', label: 'Opportunities NW' },
  { id: '901521322569', kind: 'deals', label: 'Opportunities W' },
];

type Need = { id: string; title: string; region: string | null; external_ref: string };
type Prospect = { id: string; display_name: string; region: string | null; external_ref: string | null };
type Contact = { id: string; prospect_id: string; external_ref: string | null; is_primary: boolean | null };
type FileRow = { owner: string; file_name: string; dropbox_path: string; id: string };
type Att = { id: string; title?: string; extension?: string; mimetype?: string; size?: number; url?: string };
type Comment = { id: string; comment_text?: string; comment?: any[]; user?: { username: string } | null; date?: string; reply_count?: number | string; replies?: Comment[] };
type TaskFull = { id: string; name: string; parent: string | null; text_content: string | null; attachments: Att[]; comments: Comment[] };

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const log = (o: unknown) => appendFileSync(LOG!, JSON.stringify(o) + '\n');

// ── ClickUp, read-only, ~90 calls a minute ──────────────────────────────────────────────────────────
let lastCall = 0;
async function cu<T>(path: string): Promise<T | null> {
  for (let i = 0; i < 10; i++) {
    const wait = lastCall + 650 - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    let r: Response;
    try { r = await fetch(`https://api.clickup.com/api/v2${path}`, { headers: { Authorization: TOKEN! } }); }
    catch { await sleep(5000); continue; }
    if (r.status === 429 || r.status >= 500) { await sleep(20000); continue; }
    if (r.status === 401 || r.status === 403 || r.status === 404) return null;
    if (!r.ok) throw new Error(`ClickUp ${r.status} on ${path}`);
    return await r.json() as T;
  }
  throw new Error(`ClickUp kept failing on ${path}`);
}

async function listTasks(listId: string) {
  const out = new Map<string, { id: string; name: string; parent: string | null }>();
  for (const archived of [false, true]) {
    for (let p = 0; p < 200; p++) {
      const r = await cu<{ tasks: any[]; last_page?: boolean }>(`/list/${listId}/task?page=${p}&include_closed=true&subtasks=true&archived=${archived}`);
      if (!r) break;
      for (const t of r.tasks) out.set(t.id, { id: t.id, name: t.name, parent: t.parent ?? null });
      if (r.last_page || r.tasks.length < 100) break;
    }
  }
  return out;
}

async function taskFull(id: string): Promise<TaskFull | null> {
  const file = join(CACHE!, `${id}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const t = await cu<any>(`/task/${id}`);
  if (!t) return null;
  const comments: Comment[] = [];
  const seen = new Set<string>();
  let q = '';
  for (let i = 0; i < 80; i++) {
    const r = await cu<{ comments: Comment[] }>(`/task/${id}/comment${q}`);
    const page = r?.comments ?? [];
    const fresh = page.filter(c => !seen.has(c.id));
    fresh.forEach(c => seen.add(c.id));
    comments.push(...fresh);
    if (page.length < 25 || !fresh.length) break;
    const last = page[page.length - 1];
    q = `?start=${last.date}&start_id=${last.id}`;
  }
  for (const c of comments) {
    if (Number(c.reply_count ?? 0) > 0) c.replies = (await cu<{ comments: Comment[] }>(`/comment/${c.id}/reply`))?.comments ?? [];
  }
  const full: TaskFull = { id, name: t.name, parent: t.parent ?? null, text_content: t.text_content ?? null, attachments: t.attachments ?? [], comments };
  writeFileSync(file, JSON.stringify(full));
  return full;
}

// ── App data, read once ──────────────────────────────────────────────────────────────────────────
async function readAll<T>(table: string, cols: string, f?: (q: any) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = admin.from(table).select(cols).range(from, from + 999);
    if (f) q = f(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

async function dropboxFiles(): Promise<Set<string>> {
  const out = new Set<string>();
  let r = await dbx.filesListFolder({ path: '/Marketing', recursive: true, limit: 2000 });
  for (;;) {
    for (const e of r.result.entries) if (e['.tag'] === 'file' && e.path_lower) out.add(e.path_lower);
    if (!r.result.has_more) break;
    r = await dbx.filesListFolderContinue({ cursor: r.result.cursor });
  }
  return out;
}

async function download(url: string): Promise<Buffer | null> {
  for (const headers of [{}, { Authorization: TOKEN! }] as Record<string, string>[]) {
    for (let i = 0; i < 3; i++) {
      try { const res = await fetch(url, { headers }); if (res.ok) return Buffer.from(await res.arrayBuffer()); if (res.status < 500) break; }
      catch { /* retry */ }
      await sleep(3000);
    }
  }
  return null;
}

const CHUNK = 64 * 1024 * 1024;
async function upload(path: string, buf: Buffer, autorename: boolean): Promise<string> {
  for (let i = 0; i < 5; i++) {
    try {
      if (buf.length <= 140 * 1024 * 1024) {
        const r = await dbx.filesUpload({ path, contents: buf, mode: { '.tag': 'add' }, autorename });
        return r.result.path_lower ?? path.toLowerCase();
      }
      const start = await dbx.filesUploadSessionStart({ close: false, contents: buf.subarray(0, CHUNK) });
      const sid = start.result.session_id;
      let off = CHUNK;
      while (buf.length - off > CHUNK) {
        await dbx.filesUploadSessionAppendV2({ cursor: { session_id: sid, offset: off }, close: false, contents: buf.subarray(off, off + CHUNK) });
        off += CHUNK;
      }
      const fin = await dbx.filesUploadSessionFinish({ cursor: { session_id: sid, offset: off }, commit: { path, mode: { '.tag': 'add' }, autorename }, contents: buf.subarray(off) });
      return fin.result.path_lower ?? path.toLowerCase();
    } catch (e: any) {
      const status = e?.status ?? e?.error?.status;
      if (status === 429 || status >= 500) { await sleep(10000); continue; }
      throw new Error(e?.error?.error_summary ?? e?.message ?? String(e));
    }
  }
  throw new Error('Dropbox kept failing');
}

// ── Run ───────────────────────────────────────────────────────────────────────────────────────────
const report = {
  mode: WRITE ? 'write' : 'dry run',
  tasks: 0, subtasks: 0, notInApp: [] as { list: string; id: string; name: string }[],
  notes: { already: 0, added: 0, imageSet: 0 },
  files: { ok: 0, restored: 0, added: 0, bytesNew: 0, big: 0, failed: [] as string[] },
  rowsWritten: 0,
};

async function main() {
  console.log(`${report.mode}: reading the app…`);
  const needs = await readAll<Need>('prospect_needs', 'id, title, region, external_ref', q => q.eq('external_source', 'clickup').not('external_ref', 'is', null).is('deleted_at', null));
  const prospects = await readAll<Prospect>('prospects', 'id, display_name, region, external_ref', q => q.is('deleted_at', null));
  const contacts = await readAll<Contact>('prospect_contacts', 'id, prospect_id, external_ref, is_primary');
  const needByRef = new Map(needs.map(n => [n.external_ref, n]));
  const prospectById = new Map(prospects.map(p => [p.id, p]));
  const prospectByRef = new Map(prospects.filter(p => p.external_ref).map(p => [p.external_ref!, p]));
  const contactByRef = new Map(contacts.filter(c => c.external_ref).map(c => [c.external_ref!, c]));
  const contactsOf = new Map<string, Contact[]>();
  for (const c of contacts) contactsOf.set(c.prospect_id, [...(contactsOf.get(c.prospect_id) ?? []), c]);

  const fileRows = new Map<string, FileRow[]>();   // `${table}:${owner}:${lower name}` → rows not yet matched
  const addRow = (table: string, r: FileRow) => { const k = `${table}:${r.owner}:${r.file_name.toLowerCase()}`; fileRows.set(k, [...(fileRows.get(k) ?? []), r]); };
  for (const r of await readAll<any>('need_files', 'id, need_id, file_name, dropbox_path')) addRow('need_files', { id: r.id, owner: r.need_id, file_name: r.file_name, dropbox_path: r.dropbox_path });
  for (const r of await readAll<any>('prospect_files', 'id, prospect_id, file_name, dropbox_path')) addRow('prospect_files', { id: r.id, owner: r.prospect_id, file_name: r.file_name, dropbox_path: r.dropbox_path });

  const needNotes = new Map<string, { id: string; image_path: string | null }>();
  for (const r of await readAll<any>('need_notes', 'id, need_id, external_ref, image_path', q => q.eq('external_source', 'clickup'))) needNotes.set(`${r.need_id}:${r.external_ref}`, r);
  const contactNotes = new Map<string, { id: string; image_path: string | null }>();
  for (const r of await readAll<any>('prospect_contact_notes', 'id, prospect_contact_id, external_ref, image_path', q => q.eq('external_source', 'clickup'))) contactNotes.set(`${r.prospect_contact_id}:${r.external_ref}`, r);

  const inDropbox = await dropboxFiles();
  console.log(`  ${needs.length} deals, ${prospects.length} prospects, ${inDropbox.size} files under /Marketing`);

  for (const src of SOURCES) {
    if (ONLY && ONLY !== src.kind) continue;
    const tasks = await listTasks(src.id);
    console.log(`${src.label}: ${tasks.size} tasks`);
    let n = 0;
    for (const t of tasks.values()) {
      if (n++ >= LIMIT) break;
      report.tasks++;
      if (t.parent) report.subtasks++;

      // The record: the task's own, else its parent's (subtasks).
      let owner: { kind: 'deal'; need: Need } | { kind: 'contact'; prospect: Prospect; contactId: string | null } | null = null;
      let prefix = '';
      for (let cur: { id: string; name: string; parent: string | null } | undefined = t, depth = 0; cur && depth < 5; depth++) {
        if (src.kind === 'deals' && needByRef.has(cur.id)) { owner = { kind: 'deal', need: needByRef.get(cur.id)! }; break; }
        if (src.kind === 'contacts') {
          const c = contactByRef.get(cur.id);
          if (c && prospectById.has(c.prospect_id)) { owner = { kind: 'contact', prospect: prospectById.get(c.prospect_id)!, contactId: c.id }; break; }
          const p = prospectByRef.get(cur.id);
          if (p) {
            const cs = contactsOf.get(p.id) ?? [];
            owner = { kind: 'contact', prospect: p, contactId: (cs.find(x => x.is_primary) ?? cs[0])?.id ?? null };
            break;
          }
        }
        if (!cur.parent) break;
        cur = tasks.get(cur.parent) ?? { id: cur.parent, name: '', parent: null };
      }
      if (!owner) { report.notInApp.push({ list: src.label, id: t.id, name: t.name }); continue; }
      if (t.parent) prefix = `[${t.name.trim()}] `;

      const full = await taskFull(t.id);
      if (!full) { report.files.failed.push(`${src.label} · ${t.name}: ClickUp did not return the task`); continue; }

      const table = owner.kind === 'deal' ? 'need_files' : 'prospect_files';
      const ownerId = owner.kind === 'deal' ? owner.need.id : owner.prospect.id;
      const folder = owner.kind === 'deal' ? needFolder(owner.need) : prospectFolder(owner.prospect);
      const label = owner.kind === 'deal' ? owner.need.title : owner.prospect.display_name;
      const done = new Map<string, string | null>();   // attachment id / url → dropbox path

      const ensureFile = async (att: Att): Promise<string | null> => {
        const key = att.id || att.url || '';
        if (done.has(key)) return done.get(key)!;
        if (att.url && done.has(att.url)) return done.get(att.url)!;
        const ext = att.extension && !/\s/.test(att.extension) ? att.extension : '';
        let name = sanitize(att.title || att.id);
        if (ext && !name.toLowerCase().endsWith(`.${ext.toLowerCase()}`)) name = `${name}.${ext}`;
        const rows = fileRows.get(`${table}:${ownerId}:${name.toLowerCase()}`) ?? [];
        const row = rows.shift();
        let result: string | null = null;
        if (row && inDropbox.has(row.dropbox_path.toLowerCase())) { report.files.ok++; result = row.dropbox_path; }
        else {
          if ((att.size ?? 0) > 140 * 1024 * 1024) report.files.big++;
          report.files.bytesNew += Number(att.size ?? 0);
          if (row) report.files.restored++; else report.files.added++;
          if (WRITE) {
            const buf = att.url ? await download(att.url) : null;
            if (!buf) { report.files.failed.push(`${label} · ${name}: download failed`); if (row) report.files.restored--; else report.files.added--; done.set(key, null); return null; }
            try {
              // The old row's own path when it is in this folder (same name) — else a fresh name in the folder.
              const tail = row && row.dropbox_path.toLowerCase().startsWith(folder.toLowerCase() + '/') ? row.dropbox_path.slice(folder.length + 1) : null;
              const wanted = `${folder}/${tail && tail.toLowerCase() !== name.toLowerCase() ? tail : name}`;
              const path = await upload(wanted, buf, !row);
              inDropbox.add(path);
              if (row) {
                if (path !== row.dropbox_path.toLowerCase()) {
                  await admin.from(table).update({ dropbox_path: path }).eq('id', row.id);
                  log({ op: 'update', table, id: row.id, old: row.dropbox_path, new: path });
                  report.rowsWritten++;
                }
              } else {
                const { data, error } = await admin.from(table).insert(owner!.kind === 'deal'
                  ? { need_id: ownerId, dropbox_path: path, file_name: name, uploaded_by: null }
                  : { prospect_id: ownerId, dropbox_path: path, file_name: name, uploaded_by: null }).select('id').single();
                if (error) throw new Error(error.message);
                log({ op: 'insert', table, id: data.id, path });
                report.rowsWritten++;
              }
              log({ op: 'dropbox_add', path, bytes: buf.length });
              result = path;
            } catch (e) {
              report.files.failed.push(`${label} · ${name}: ${e instanceof Error ? e.message : e}`);
              if (row) report.files.restored--; else report.files.added--;
            }
          } else result = row?.dropbox_path ?? `${folder}/${name}`.toLowerCase();
        }
        done.set(key, result);
        if (att.url) done.set(att.url, result);
        return result;
      };

      const writeNote = async (c: Comment) => {
        const blocks = c.comment ?? [];
        const bookmark = blocks.find(b => b.type === 'bookmark' && b.bookmark?.url);
        const atts = blocks.filter(b => (b.type === 'attachment' && b.attachment) || (b.type === 'image' && b.image?.url));
        let imagePath: string | null = null;
        for (const b of atts) {
          const att: Att | undefined = b.attachment ?? (b.image?.url ? { id: b.image.url, title: b.text || 'image', url: b.image.url, mimetype: 'image/' } : undefined);
          if (!att) continue;
          const p = await ensureFile(att);
          if (p && !imagePath && ((att.mimetype ?? '').startsWith('image/') || b.type === 'image')) imagePath = p;
        }
        const text = c.comment_text?.trim() || (bookmark ? bookmark.bookmark.url : '') || atts.map(b => b.text || b.attachment?.title).filter(Boolean).join(', ');
        if (!text && !imagePath) return;
        const doc = /^\s*\[Doc Embed:\s*([^\]]+)\]\s*$/.exec(text);
        const docUrl = doc ? `https://app.clickup.com/14202247/v/dc/${doc[1].trim()}` : null;
        const body = prefix + (doc ? 'Attached a ClickUp Doc' : text || '(attachment)');
        const at = c.date ? new Date(Number(c.date)).toISOString() : null;
        if (owner!.kind === 'deal') {
          const had = needNotes.get(`${owner!.need.id}:${c.id}`);
          if (had) { report.notes.already++; if (imagePath && !had.image_path) { report.notes.imageSet++; if (WRITE) { await admin.from('need_notes').update({ image_path: imagePath }).eq('id', had.id); log({ op: 'update', table: 'need_notes', id: had.id, old: null, image_path: imagePath }); report.rowsWritten++; } } return; }
          report.notes.added++;
          if (!WRITE) return;
          const { data, error } = await admin.from('need_notes').insert({
            need_id: owner!.need.id, author_name: c.user?.username ?? null, body, image_path: imagePath,
            link_url: docUrl ?? bookmark?.bookmark?.url ?? null, link_title: doc ? `ClickUp Doc ${doc[1].trim()}` : bookmark?.bookmark?.title ?? null,
            link_thumbnail_url: bookmark?.bookmark?.thumbnail_url ?? null, source_created_at: at, external_source: 'clickup', external_ref: c.id,
          }).select('id').single();
          if (error) { report.files.failed.push(`${label} · note ${c.id}: ${error.message}`); report.notes.added--; return; }
          needNotes.set(`${owner!.need.id}:${c.id}`, { id: data.id, image_path: imagePath });
          log({ op: 'insert', table: 'need_notes', id: data.id }); report.rowsWritten++;
        } else {
          const cid = owner!.contactId;
          if (!cid) { report.files.failed.push(`${label}: no contact person to hold the notes`); return; }
          const had = contactNotes.get(`${cid}:${c.id}`);
          if (had) { report.notes.already++; if (imagePath && !had.image_path) { report.notes.imageSet++; if (WRITE) { await admin.from('prospect_contact_notes').update({ image_path: imagePath }).eq('id', had.id); log({ op: 'update', table: 'prospect_contact_notes', id: had.id, old: null, image_path: imagePath }); report.rowsWritten++; } } return; }
          report.notes.added++;
          if (!WRITE) return;
          const { data, error } = await admin.from('prospect_contact_notes').insert({
            prospect_contact_id: cid, author_name: c.user?.username ?? null,
            body: docUrl ? `${body}\n${docUrl}` : bookmark && text !== bookmark.bookmark.url ? `${body}\n${bookmark.bookmark.url}` : body,
            image_path: imagePath, source_created_at: at, external_source: 'clickup', external_ref: c.id,
          }).select('id').single();
          if (error) { report.files.failed.push(`${label} · note ${c.id}: ${error.message}`); report.notes.added--; return; }
          contactNotes.set(`${cid}:${c.id}`, { id: data.id, image_path: imagePath });
          log({ op: 'insert', table: 'prospect_contact_notes', id: data.id }); report.rowsWritten++;
        }
      };

      // A subtask's own text ("Follow up notes" …) is a note on the parent.
      if (t.parent && full.text_content?.trim()) await writeNote({ id: `desc:${t.id}`, comment_text: full.text_content.trim(), user: null });
      for (const c of [...full.comments].reverse()) {
        await writeNote(c);
        for (const r of c.replies ?? []) await writeNote(r);
      }
      for (const att of full.attachments) await ensureFile(att);

      if (report.tasks % 100 === 0) console.log(`  …${report.tasks} tasks · notes +${report.notes.added} · files +${report.files.added} restored ${report.files.restored} · ${(report.files.bytesNew / 1073741824).toFixed(2)} GB`);
    }
  }

  if (WRITE) {
    await admin.from('audit_log').insert({
      actor_id: null, action: 'clickup.full_pull', resource: 'clickup',
      new_value: { tasks: report.tasks, notes: report.notes, files: { ...report.files, failed: report.files.failed.length }, rowsWritten: report.rowsWritten, log: LOG },
    });
  }
  writeFileSync(LOG!.replace(/\.[^.]+$/, '') + '.report.json', JSON.stringify(report, null, 1));
  console.log('\n── Done ──');
  console.log(JSON.stringify({ ...report, notInApp: report.notInApp.length, files: { ...report.files, failed: report.files.failed.length, GB: (report.files.bytesNew / 1073741824).toFixed(2) } }, null, 1));
}

main().catch(e => { console.error('FAILED:', e instanceof Error ? e.message : e); writeFileSync(LOG!.replace(/\.[^.]+$/, '') + '.report.json', JSON.stringify(report, null, 1)); process.exit(1); });
