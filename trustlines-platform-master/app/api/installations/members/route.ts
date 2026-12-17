import { NextResponse } from 'next/server';
import { logAudit } from '@/lib/audit/log';
import { failed, requireInstallations } from '@/lib/installations/access';
import { teamLabel } from '@/lib/installations/compute';
import { cleanMember, renameInList, renameInTeamText } from '@/lib/installations/members';

/* eslint-disable @typescript-eslint/no-explicit-any */

const missing = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /install_members/.test(e.message ?? ''));

// T-Lines PM → Installation → Teams → Members List: an installer's details (install_members, 180).
export async function GET() {
  const { admin, deny } = await requireInstallations();
  if (deny) return deny;
  const { data, error } = await admin.from('install_members').select('*').order('name');
  if (error) return missing(error) ? NextResponse.json({ members: [], setupNeeded: true }) : failed(error);
  return NextResponse.json({ members: data ?? [] });
}

/**
 * Save one installer. Body: { originalName, name, phone, email, role, branch, notes, active }.
 * A new name renames them in every team that lists them and in the rows' team text.
 * Returns the member, the teams that changed and the rows whose team text changed.
 */
export async function PUT(req: Request) {
  const { user, admin, canEdit, deny } = await requireInstallations();
  if (deny) return deny;
  if (!canEdit) return NextResponse.json({ error: 'You can’t edit the installation teams' }, { status: 403 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const original = String(body?.originalName ?? '').trim();
  if (!original) return NextResponse.json({ error: 'Which installer?' }, { status: 400 });
  const clean = cleanMember(body ?? {});
  if ('error' in clean) return NextResponse.json({ error: clean.error }, { status: 400 });
  const m = clean.member;
  const renamed = m.name !== original;
  const now = new Date().toISOString();

  const { data: all, error: e0 } = await admin.from('install_members').select('*');
  if (e0) return missing(e0) ? NextResponse.json({ error: 'Run migration 180_install_members.sql first.' }, { status: 503 }) : failed(e0);
  const list = (all ?? []) as any[];
  const mine = list.find(r => r.name.toLowerCase() === original.toLowerCase());
  const clash = list.find(r => r.name.toLowerCase() === m.name.toLowerCase() && r.id !== mine?.id);
  if (clash) return NextResponse.json({ error: `There is already an installer called ${clash.name}` }, { status: 409 });

  const res = mine
    ? await admin.from('install_members').update({ ...m, updated_by: user.id, updated_at: now }).eq('id', mine.id).select('*').single()
    : await admin.from('install_members').insert({ ...m, updated_by: user.id }).select('*').single();
  if (res.error?.code === '23505') return NextResponse.json({ error: 'There is already an installer with that name' }, { status: 409 });
  if (res.error) return failed(res.error);

  // A new name: every team listing them, their rows' snapshots, and rows with the name typed in.
  const teams: any[] = [];
  const rows: { id: string; team: string | null }[] = [];
  if (renamed) {
    const { data: ts } = await admin.from('install_teams').select('*');
    for (const t of (ts ?? []) as any[]) {
      const next = renameInList(t.members ?? [], original, m.name);
      if (next === t.members) continue;
      const { data: saved } = await admin.from('install_teams').update({ members: next, updated_at: now }).eq('id', t.id).select('*').single();
      if (!saved) continue;
      teams.push(saved);
      const { data: linked } = await admin.from('installations').update({ team: teamLabel(saved) }).eq('team_id', t.id).select('id, team');
      rows.push(...((linked ?? []) as { id: string; team: string | null }[]));
    }
    const { data: typed } = await admin.from('installations').select('id, team').is('team_id', null).not('team', 'is', null).limit(5000);
    for (const r of (typed ?? []) as { id: string; team: string | null }[]) {
      const next = renameInTeamText(r.team, original, m.name);
      if (next === r.team) continue;
      await admin.from('installations').update({ team: next }).eq('id', r.id);
      rows.push({ id: r.id, team: next });
    }
  }
  await logAudit({
    actorId: user.id, action: 'installation.member_saved', resource: `install_member:${res.data.id}`,
    oldValue: mine ? { name: mine.name, phone: mine.phone, email: mine.email, role: mine.role, branch: mine.branch, active: mine.active } : { name: original },
    newValue: { name: m.name, phone: m.phone, email: m.email, role: m.role, branch: m.branch, active: m.active, teams: teams.length, rows: rows.length },
  });
  return NextResponse.json({ member: res.data, teams, rows });
}
