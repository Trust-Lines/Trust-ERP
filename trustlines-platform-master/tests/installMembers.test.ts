import { describe, expect, it } from 'vitest';
import { cleanMember, renameInList, renameInTeamText } from '@/lib/installations/members';

describe('cleanMember', () => {
  it('trims and keeps the details', () => {
    const r = cleanMember({ name: '  Terrence  ', phone: ' 555 ', email: 't@x.com', role: 'Lead', branch: 'ne', notes: '', active: true });
    expect(r).toEqual({ member: { name: 'Terrence', phone: '555', email: 't@x.com', role: 'Lead', branch: 'NE', notes: null, active: true } });
  });
  it('refuses bad input', () => {
    expect('error' in cleanMember({ name: '' })).toBe(true);
    expect('error' in cleanMember({ name: 'A (B)' })).toBe(true);
    expect('error' in cleanMember({ name: 'A', email: 'nope' })).toBe(true);
    expect('error' in cleanMember({ name: 'A', branch: 'XX' })).toBe(true);
  });
});

describe('renaming an installer', () => {
  it('renames in a team list, case-insensitive, without duplicates', () => {
    expect(renameInList(['Terrence', 'Robert'], 'terrence', 'Terry')).toEqual(['Terry', 'Robert']);
    expect(renameInList(['Terrence', 'Terry'], 'Terrence', 'Terry')).toEqual(['Terry']);
    const same = ['Robert'];
    expect(renameInList(same, 'Terrence', 'Terry')).toBe(same);
  });
  it('renames inside typed team text', () => {
    expect(renameInTeamText('TEAM B (Terrence, Robert)', 'Terrence', 'Terry')).toBe('TEAM B (Terry, Robert)');
    expect(renameInTeamText('TEAM B (Terrencex, Robert)', 'Terrence', 'Terry')).toBe('TEAM B (Terrencex, Robert)');
    expect(renameInTeamText('terrence', 'Terrence', 'Terry')).toBe('Terry');
    expect(renameInTeamText(null, 'Terrence', 'Terry')).toBeNull();
  });
});
