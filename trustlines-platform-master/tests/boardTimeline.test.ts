import { describe, it, expect } from 'vitest';
import { cardTimeline, planForward, planFromInstall, cleanDays, timelineChip, addDays, MIN_DAYS } from '@/lib/board/timeline';
import { PAGE_LEGACY_ROLES } from '@/lib/permissions/catalog';

const none = { priority: false, days: {} };

describe('default plan (let it flow)', () => {
  it('lays the standard times out from the Finalization day — about 4 months', () => {
    const plan = planForward('2026-01-01', none);
    expect(plan.map(s => [s.phase, s.end])).toEqual([
      ['design_proposal', '2026-01-15'], ['msci', '2026-01-22'], ['technical', '2026-01-29'],
      ['production', '2026-02-28'], ['shipped', '2026-03-30'], ['installation', '2026-04-29'],
    ]);
  });
  it('uses the PM’s own days for a step, but never for Shipped / Installation', () => {
    const plan = planForward('2026-01-01', { priority: false, days: { technical: 21, shipped: 10 } });
    expect(plan.find(s => s.phase === 'technical')).toMatchObject({ days: 21, custom: true, end: '2026-02-12' });
    expect(plan.find(s => s.phase === 'shipped')).toMatchObject({ days: 30, custom: false });
  });
  it('is late once the current step’s end has passed', () => {
    const t = cardTimeline({ stage: 'finalization', start: '2026-01-01', installDate: null, setting: none }, '2026-01-25');
    expect(t).toMatchObject({ mode: 'flow', due: '2026-01-22', daysLeft: -3, status: 'late' });
    expect(timelineChip(t)).toBe('3 days late');
  });
  it('needs no installation date', () => {
    const t = cardTimeline({ stage: 'technical', start: '2026-01-01', installDate: null, setting: none }, '2026-01-10');
    expect(t.status).toBe('ok');
  });
  it('notes when the flow reaches installation after the card’s date (still makeable)', () => {
    const t = cardTimeline({ stage: 'finalization', start: '2026-01-01', installDate: '2026-03-20', setting: none }, '2026-01-05');
    expect(t.impossible).toBeNull();
    expect(t.flowAfterInstall).toBe('2026-03-30');
  });
});

describe('priority plan (locked to the installation date)', () => {
  const prio = { priority: true, days: {} };
  it('gives Installation and Shipped a month and shares the rest', () => {
    const fit = planFromInstall('2026-09-01', '2026-01-01', prio)!;
    expect(fit.tight).toBe(false);
    expect(fit.plan.find(s => s.phase === 'shipped')).toMatchObject({ start: '2026-08-02', end: '2026-09-01', days: 30 });
    expect(fit.plan.find(s => s.phase === 'installation')).toMatchObject({ start: '2026-09-01', end: '2026-10-01' });
    expect(fit.plan[0].start).toBe('2026-01-01');
    const days = Object.fromEntries(fit.plan.map(s => [s.phase, s.days]));
    expect(days.production).toBeGreaterThan(days.design_proposal);
    expect(days.design_proposal + days.msci + days.technical + days.production).toBe(213);
  });
  it('shortens the early steps when tight, never below their shortest times', () => {
    const fit = planFromInstall('2026-03-15', '2026-01-01', prio)!;   // 43 days before Shipped
    expect(fit.tight).toBe(true);
    expect(fit.plan[0].start).toBe('2026-01-01');
    for (const s of fit.plan) expect(s.days).toBeGreaterThanOrEqual(MIN_DAYS[s.phase]);
  });
  it('gives no squeezed plan when even the shortest times don’t fit', () => {
    expect(planFromInstall('2026-02-15', '2026-01-01', prio)).toBeNull();
  });
  it('keeps the PM’s days and shares only the rest', () => {
    const fit = planFromInstall('2026-09-01', '2026-01-01', { priority: true, days: { technical: 21 } })!;
    expect(fit.plan.find(s => s.phase === 'technical')).toMatchObject({ days: 21, custom: true });
    expect(fit.plan.find(s => s.phase === 'production')!.end).toBe('2026-08-02');
  });
  it('asks for the installation date when there is none', () => {
    const t = cardTimeline({ stage: 'technical', start: '2026-01-01', installDate: null, setting: prio }, '2026-01-10');
    expect(t.status).toBe('no_date');
    expect(timelineChip(t)).toBe('Set install date');
  });
  it('gives Ready For Installation no deadline and Opportunity no plan', () => {
    expect(cardTimeline({ stage: 'ready', start: '2026-01-01', installDate: '2026-09-01', setting: prio }, '2026-08-20').status).toBe('none');
    // Waiting in Ready with the installation date gone by: late.
    expect(cardTimeline({ stage: 'ready', start: '2026-01-01', installDate: '2026-09-01', setting: prio }, '2026-09-05').status).toBe('late');
    expect(cardTimeline({ stage: 'opportunity', start: null, installDate: '2026-09-01', setting: prio }).plan).toBeNull();
  });
  it('is due soon in the last days of a step', () => {
    const t = cardTimeline({ stage: 'shipped', start: '2026-01-01', installDate: '2026-09-01', stepSince: '2026-08-02', setting: prio }, addDays('2026-09-01', -2));
    expect(t).toMatchObject({ status: 'soon', daysLeft: 2 });
  });
});

describe('an installation date that can’t be made (#492 case)', () => {
  // Finalization 11/21, in PO + PF since 12/12, installation set to 12/15, today 12/17.
  const input = { stage: 'technical', start: '2026-11-21', installDate: '2026-12-15', stepSince: '2026-12-12' };
  for (const priority of [false, true]) {
    it(`is late (red) and proposes the earliest dates — ${priority ? 'Priority' : 'flow'}`, () => {
      const t = cardTimeline({ ...input, setting: { priority, days: {} } }, '2026-12-17');
      expect(t.status).toBe('late');
      expect(t.impossible).toEqual({ fastest: '2027-01-31', standard: '2027-02-17' });
      expect(timelineChip(t)).toBe('Install date at risk');
      // No zero-day steps, nothing before the Finalization day.
      for (const s of t.plan!) { expect(s.days).toBeGreaterThan(0); expect(s.start >= '2026-11-21').toBe(true); }
    });
  }
  it('plans to the proposed date once it is set', () => {
    const t = cardTimeline({ ...input, installDate: '2027-01-31', setting: { priority: true, days: {} } }, '2026-12-17');
    expect(t.impossible).toBeNull();
    expect(t.plan!.find(s => s.phase === 'shipped')).toMatchObject({ start: '2027-01-01', end: '2027-01-31' });
  });
});

describe('settings', () => {
  it('drops bad day values', () => {
    expect(cleanDays({ technical: 21, msci: 0, production: 'x', shipped: 20, installation: 10, nope: 5 })).toEqual({ technical: 21 });
  });
  it('is for the GM (plus the Coordinator) until the Roles page says otherwise', () => {
    expect(PAGE_LEGACY_ROLES['edit.board_timeline']).toEqual(['general_manager']);
  });
});
