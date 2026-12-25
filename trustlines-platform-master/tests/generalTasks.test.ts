import { describe, expect, it } from 'vitest';
import { parseTaskInput } from '@/lib/tasks/generalShared';
import { canChangeStatus, canEditTask, isPartOf } from '@/lib/tasks/general';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

describe('parseTaskInput', () => {
  it('needs a title and cleans the rest', () => {
    expect(parseTaskInput({ title: '  ' }).ok).toBe(false);
    const r = parseTaskInput({ title: ' Call site ', description: '', projectId: '', assigneeId: A, mentionIds: [B, B], dueDate: '2027-01-05' });
    expect(r).toEqual({ ok: true, value: { title: 'Call site', description: null, projectId: null, assigneeId: A, mentionIds: [B], dueDate: '2027-01-05' } });
  });
  it('rejects bad ids and dates', () => {
    expect(parseTaskInput({ title: 'x', assigneeId: 'nope' }).ok).toBe(false);
    expect(parseTaskInput({ title: 'x', mentionIds: ['nope'] }).ok).toBe(false);
    expect(parseTaskInput({ title: 'x', dueDate: '05/01/2027' }).ok).toBe(false);
  });
  it('partial edit keeps only the given fields', () => {
    expect(parseTaskInput({ dueDate: null }, true)).toEqual({ ok: true, value: { dueDate: null } });
  });
});

describe('task access', () => {
  const t = { assignee_id: A, created_by: B, mention_ids: [C] };
  it('assignee, creator and mentioned people are part of it', () => {
    expect([A, B, C].every(id => isPartOf(t, id))).toBe(true);
    expect(isPartOf(t, '44444444-4444-4444-8444-444444444444')).toBe(false);
  });
  it('mentioned people only read; creator edits; assignee changes status', () => {
    expect(canChangeStatus(t, A, false)).toBe(true);
    expect(canChangeStatus(t, C, false)).toBe(false);
    expect(canEditTask(t, A, false)).toBe(false);
    expect(canEditTask(t, B, false)).toBe(true);
    expect(canEditTask(t, C, true)).toBe(true);
  });
});
