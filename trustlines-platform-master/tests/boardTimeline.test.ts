import { describe, it, expect } from 'vitest';
import { cardTimeline, planForward, planFromInstall, cleanDays, timelineChip, addDays } from '@/lib/board/timeline';
import { PAGE_LEGACY_ROLES } from '@/lib/permissions/catalog';

const none = { priority: false, days: {} };

describe('priority plan', () => {
  it('lays the standard times out from the Finalization day — about 4 months', () => {
    const plan = planForward('2026-01-01', { priority: true, days: {} });
    expect(plan.map(s => [s.phase, s.end])).toEqual([
      ['design_proposal', '2026-01-15'], ['msci', '2026-01-22'], ['technical', '2026-01-29'],
      ['production', '2026-02-28'], ['shipped', '2026-03-30'], ['installation', '2026-04-29'],
    ]);
  });
  it('uses the PM’s own days for a step', () => {
    const plan = planForward('2026-01-01', { priority: true, days: { technical: 21 } });
    expect(plan.find(s => s.phase === 'technical')).toMatchObject({ days: 21, custom: true, end: '2026-02-12' });
  });
  it('is late once the current step’s end has passed', () => {
    const t = cardTimeline({ stage: 'finalization', start: '2026-01-01', installDate: null, setting: { priority: true, days: {} } }, '2026-01-25');
    expect(t).toMatchObject({ mode: 'priority', due: '2026-01-22', daysLeft: -3, status: 'late' });
    expect(timelineChip(t)).toBe('3 days late');
  });
});

describe('default plan (back from the installation date)', () => {
  it('gives Installation and Shipped a month and shares the rest in proportion', () => {
    // 8 months ahead: plenty of time, the early steps are stretched.
    const { plan, tight } = planFromInstall('2026-09-01', '2026-01-01', none);
    expect(tight).toBe(false);
    expect(plan.find(s => s.phase === 'shipped')).toMatchObject({ start: '2026-08-02', end: '2026-09-01' });
    expect(plan.find(s => s.phase === 'installation')).toMatchObject({ start: '2026-09-01', end: '2026-10-01' });
    expect(plan[0].start).toBe('2026-01-01');
    expect(plan.find(s => s.phase === 'production')!.end).toBe('2026-08-02');
    const days = Object.fromEntries(plan.map(s => [s.phase, s.days]));
    expect(days.production).toBeGreaterThan(days.design_proposal);
    expect(days.design_proposal + days.msci + days.technical + days.production).toBe(213);
  });
  it('flags a tight plan when there is less time than the standard steps need', () => {
    const { tight, plan } = planFromInstall('2026-03-01', '2026-01-01', none);
    expect(tight).toBe(true);
    expect(plan[0].start).toBe('2026-01-01');
  });
  it('keeps the PM’s days and shares only the rest', () => {
    const { plan } = planFromInstall('2026-09-01', '2026-01-01', { priority: false, days: { technical: 21 } });
    expect(plan.find(s => s.phase === 'technical')).toMatchObject({ days: 21, custom: true });
    expect(plan.find(s => s.phase === 'production')!.end).toBe('2026-08-02');
  });
  it('asks for the installation date when there is none', () => {
    const t = cardTimeline({ stage: 'technical', start: '2026-01-01', installDate: null, setting: none }, '2026-01-10');
    expect(t.status).toBe('no_date');
    expect(timelineChip(t)).toBe('Set install date');
  });
  it('gives Ready For Installation no deadline and Opportunity no plan', () => {
    expect(cardTimeline({ stage: 'ready', start: '2026-01-01', installDate: '2026-09-01', setting: none }).status).toBe('none');
    expect(cardTimeline({ stage: 'opportunity', start: null, installDate: '2026-09-01', setting: none }).plan).toBeNull();
  });
  it('is due soon in the last days of a step', () => {
    const t = cardTimeline({ stage: 'shipped', start: '2026-01-01', installDate: '2026-09-01', setting: none }, addDays('2026-09-01', -2));
    expect(t).toMatchObject({ status: 'soon', daysLeft: 2 });
  });
});

describe('settings', () => {
  it('drops bad day values', () => {
    expect(cleanDays({ technical: 21, msci: 0, production: 'x', shipped: 400, nope: 5 })).toEqual({ technical: 21 });
  });
  it('is for the GM and T-Lines PMs until the Roles page says otherwise', () => {
    expect(PAGE_LEGACY_ROLES['edit.board_timeline']).toEqual(['general_manager', 'tlines_pm']);
  });
});
