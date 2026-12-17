import { describe, it, expect } from 'vitest';
import { cardTimeline, planForward, planFromInstall, cleanDays, timelineChip } from '@/lib/board/timeline';
import { PAGE_LEGACY_ROLES } from '@/lib/permissions/catalog';

const none = { priority: false, days: {} };
const prio = { priority: true, days: {} };
const find = (t: { plan: { phase: string; start: string; end: string; days: number }[] | null }, p: string) => t.plan!.find(s => s.phase === p)!;

describe('plan from the installation date (every project)', () => {
  it('gives Installation and Shipped a month and shares Finalization → Shipped', () => {
    const fit = planFromInstall('2026-09-01', '2026-01-01', none);
    expect(fit).toMatchObject({ tight: false, fits: true });
    expect(fit.plan.find(s => s.phase === 'shipped')).toMatchObject({ start: '2026-08-02', end: '2026-09-01', days: 30 });
    expect(fit.plan.find(s => s.phase === 'installation')).toMatchObject({ start: '2026-09-01', end: '2026-10-01' });
    expect(fit.plan[0].start).toBe('2026-01-01');
    const d = Object.fromEntries(fit.plan.map(s => [s.phase, s.days]));
    expect(d.design_proposal + d.msci + d.technical + d.production).toBe(213);
  });
  it('spreads a far date sensibly: the spare time goes mostly to Finalization', () => {
    const d = Object.fromEntries(planFromInstall('2026-09-01', '2026-01-01', none).plan.map(s => [s.phase, s.days]));
    // 213 days: standard 58 + 155 spare (40/30/15/15).
    expect(d).toMatchObject({ design_proposal: 76, msci: 54, technical: 30 });
    expect(d.production).toBe(53);
    expect(d.design_proposal).toBeGreaterThan(d.msci);
    expect(d.msci).toBeGreaterThan(d.technical);
  });
  it('squeezes when tight; below the shortest times it says so', () => {
    const fit = planFromInstall('2026-03-15', '2026-01-01', none);   // 43 days before Shipped
    expect(fit).toMatchObject({ tight: true, belowMin: false, fits: true });
    const tiny = planFromInstall('2026-03-02', '2026-01-01', none);  // 30 days
    expect(tiny).toMatchObject({ belowMin: true, fits: true });
    for (const s of tiny.plan) expect(s.days).toBeGreaterThan(0);
    // Production keeps its three weeks; the earlier steps share the other 9 days.
    expect(tiny.plan.find(s => s.phase === 'production')!.days).toBe(21);
    expect(planFromInstall('2026-02-20', '2026-01-01', none).fits).toBe(false);   // 20 days: not even Production
  });
  it('never lets a PM give Production under three weeks', () => {
    const fit = planFromInstall('2026-09-01', '2026-01-01', { priority: false, days: { production: 10 } });
    expect(fit.plan.find(s => s.phase === 'production')!.days).toBe(21);
  });
  it('keeps the PM’s days and never changes Shipped / Installation', () => {
    const fit = planFromInstall('2026-09-01', '2026-01-01', { priority: false, days: { technical: 21, shipped: 5 } });
    expect(fit.plan.find(s => s.phase === 'technical')).toMatchObject({ days: 21, custom: true });
    expect(fit.plan.find(s => s.phase === 'shipped')).toMatchObject({ days: 30 });
  });
  it('without an installation date: standard times, and a request for the date', () => {
    const t = cardTimeline({ stage: 'technical', start: '2026-01-01', installDate: null, setting: none }, '2026-01-10');
    expect(t.status).toBe('no_date');
    expect(timelineChip(t)).toBe('Set install date');
    expect(t.plan).toEqual(planForward('2026-01-01', none));
  });
  it('on track: no warning', () => {
    const t = cardTimeline({ stage: 'technical', start: '2026-01-01', installDate: '2026-06-01', setting: none }, '2026-01-20');
    expect(t).toMatchObject({ behind: false, status: 'ok' });
    expect(timelineChip(t)).toBeNull();
  });
  it('gives Opportunity no plan', () => {
    expect(cardTimeline({ stage: 'opportunity', start: null, installDate: '2026-09-01', setting: none }).plan).toBeNull();
  });
});

describe('default project, behind: the steps slip and installation moves', () => {
  it('proposes the new installation date at the standard times from today', () => {
    // Plan: Finalization 01/01 → install 04/01, so PO + PF is due ~01/29. Still in it on 02/10 (since 01/25).
    const t = cardTimeline({ stage: 'technical', start: '2026-01-01', installDate: '2026-04-01', stepSince: '2026-01-25', setting: none }, '2026-02-10');
    expect(t).toMatchObject({ behind: true, status: 'late' });
    // PO + PF over its 7 days → 1 more day; Production 30; Shipped 30.
    expect(find(t, 'technical').end).toBe('2026-02-11');
    expect(t.projection).toBe('2026-04-12');
    expect(timelineChip(t)).toBe('Late · install 04/12');
  });
  it('an installation date only extra hands could make slips too', () => {
    const t = cardTimeline({ stage: 'finalization', start: '2026-01-01', installDate: '2026-02-20', setting: none }, '2026-01-03');
    expect(t.behind).toBe(true);
    expect(t.projection! > '2026-02-20').toBe(true);
  });
});

describe('priority project: the installation date never moves', () => {
  it('when behind, squeezes what is left from today and keeps the date', () => {
    const t = cardTimeline({ stage: 'technical', start: '2026-01-01', installDate: '2026-04-15', stepSince: '2026-01-25', setting: prio }, '2026-02-20');
    expect(t).toMatchObject({ behind: true, status: 'late', shortBy: null });
    expect(find(t, 'installation').start).toBe('2026-04-15');
    expect(find(t, 'production').end).toBe('2026-03-16');           // meets Shipped
    expect(find(t, 'production').days).toBeGreaterThanOrEqual(21);
    expect(find(t, 'technical').end > '2026-02-20').toBe(true);
    expect(timelineChip(t)).toMatch(/^Late · catch up by /);
  });
  it('always shows how long the current step has left', () => {
    const t = cardTimeline({ stage: 'technical', start: '2026-01-01', installDate: '2026-06-01', setting: prio }, '2026-01-20');
    expect(t.behind).toBe(false);
    expect(timelineChip(t)).toMatch(/^Due in \d+ days$/);
  });
  it('flags steps squeezed below their shortest times', () => {
    const t = cardTimeline({ stage: 'finalization', start: '2026-01-01', installDate: '2026-03-02', setting: prio }, '2026-01-03');
    expect(t).toMatchObject({ behind: false, belowMin: true });
    expect(find(t, 'installation').start).toBe('2026-03-02');
    expect(find(t, 'production').days).toBe(21);
  });
});

describe('#492 Jerry’s Market & Deli (Finalization 11/21, in PO + PF since 12/12, installation 12/15, today 12/17)', () => {
  const input = { stage: 'technical', start: '2026-11-21', installDate: '2026-12-15', stepSince: '2026-12-12' };
  it('default: late, installation moves to 02/17/2027', () => {
    const t = cardTimeline({ ...input, setting: none }, '2026-12-17');
    expect(t).toMatchObject({ behind: true, status: 'late', projection: '2027-02-17' });
    for (const s of t.plan!) { expect(s.days).toBeGreaterThan(0); expect(s.start >= '2026-11-21').toBe(true); }
  });
  it('priority: the date stays, and it says it is missed even at a day per step', () => {
    const t = cardTimeline({ ...input, setting: prio }, '2026-12-17');
    expect(t).toMatchObject({ behind: true, status: 'late' });
    expect(t.shortBy).toBe(54);   // PO + PF 1 day, Production its 3 weeks, Shipped a month
    expect(timelineChip(t)).toBe('Install date at risk');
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
