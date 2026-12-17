// Installation team members (install_members, migration 180): an installer's details by name.
import { BRANCHES } from './compute';

export interface InstallMember {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  role: string | null;
  branch: string | null;
  notes: string | null;
  active: boolean;
}

export type MemberDraft = Omit<InstallMember, 'id'>;

const text = (v: unknown, max: number) => (v == null ? null : String(v).trim().replace(/\s+/g, ' ').slice(0, max) || null);

/** A member form from the browser → the row to store, or an error. */
export function cleanMember(body: Record<string, unknown>): { member: MemberDraft } | { error: string } {
  const name = String(body.name ?? '').trim().replace(/\s+/g, ' ');
  if (!name) return { error: 'Give the installer a name' };
  if (name.length > 40) return { error: 'Name is too long' };
  if (/[(),]/.test(name)) return { error: 'A name can’t contain brackets or commas' };
  const email = text(body.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'That email doesn’t look right' };
  const branch = body.branch == null || body.branch === '' ? null : String(body.branch).toUpperCase();
  if (branch !== null && !(BRANCHES as readonly string[]).includes(branch)) return { error: 'Branch must be NE, SE, NW or CVW' };
  return {
    member: {
      name, email, branch,
      phone: text(body.phone, 40), role: text(body.role, 60),
      notes: body.notes == null ? null : String(body.notes).trim().slice(0, 1000) || null,
      active: body.active !== false,
    },
  };
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A team's members with one renamed (case-insensitive; no duplicate if the new name is there). */
export function renameInList(members: string[], from: string, to: string): string[] {
  if (!members.some(m => same(m, from))) return members;
  const out: string[] = [];
  for (const m of members) {
    const n = same(m, from) ? to : m;
    if (!out.some(x => same(x, n))) out.push(n);
  }
  return out;
}

/** A row's typed team text ("TEAM B (Terrence, Robert)" / "Terrence") with one installer renamed. */
export function renameInTeamText(team: string | null, from: string, to: string): string | null {
  if (!team) return team;
  const m = team.match(/^(.*?)\(([^)]*)\)(.*)$/);
  if (m) {
    const names = m[2].split(',').map(s => s.trim());
    if (!names.some(n => same(n, from))) return team;
    return `${m[1]}(${names.map(n => (same(n, from) ? to : n)).join(', ')})${m[3]}`;
  }
  return same(team, from) ? to : team;
}
