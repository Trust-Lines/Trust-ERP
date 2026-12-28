import { describe, expect, it } from 'vitest';
import { findStep, withFileSteps, type StepRecord } from '@/lib/workflow/steps';

const doc = (doc_type: string, cat_group: string | null, step_key: string | null = null) => ({ id: doc_type + cat_group, step_key, cat_group, doc_type, version: 1, dropbox_version: 1, status: 'draft' });

describe('steps filled from files', () => {
  it('marks a step done when its document is in Dropbox', () => {
    const s = withFileSteps([], [doc('plan_layout', null)], 'p', 'Millwork');
    expect(findStep(s, 'phase1', 'plan_layout')?.status).toBe('done');
    expect(findStep(s, 'phase1', 'design_proposal')).toBeUndefined();
  });
  it('fills a type\'s steps from its files', () => {
    const s = withFileSteps([], [doc('book', 'millwork')], 'p', 'Millwork');
    expect(findStep(s, 'phase3', 'book', 'millwork')?.status).toBe('done');
  });
  it('never overrides a recorded decision', () => {
    const rec = { id: 'r', project_id: 'p', phase: 'phase1', cat_group: null, step_key: 'plan_layout', status: 'rejected' } as StepRecord;
    expect(findStep(withFileSteps([rec], [doc('plan_layout', null)], 'p', []), 'phase1', 'plan_layout')?.status).toBe('rejected');
  });
});
