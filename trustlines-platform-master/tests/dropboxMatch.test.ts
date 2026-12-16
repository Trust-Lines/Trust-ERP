import { describe, expect, it } from 'vitest';
import { clientOf, dealKey, folderKey, looksLikeProject, matchProject, placeOf, type MatchProject } from '@/lib/dropbox/match';
import { oldLayoutClient, organizePlan } from '@/lib/dropbox/organize';

const NW = '/D-Projects/T LINES/1-Store Maker/T Lines NW Projects';
const f = (p: string) => ({ path_display: p, path_lower: p.toLowerCase(), name: p.split('/').pop()! });
const proj = (o: Partial<MatchProject>): MatchProject => ({
  id: 'x', code: null, name: null, region: 'TLINES_NW', service_line: 'store_maker', current_stage: 'finalization', dropbox_root_path: null, ...o,
});

describe('folder names', () => {
  it('recognizes project folders, not years or step folders', () => {
    for (const n of ['STNE 409 - Town', '409-Briarcliff Manor', 'PSNW480-Brookfield', 'EX-5 NACS EXHIBITION', '13P', 'P-12R', '1150-Marysville, WA']) expect(looksLikeProject(n)).toBe(true);
    for (const n of ['2026', '1-Finalization', '3-Production & Delivery', 'Clients', 'Under Working', 'T Lines NW Projects']) expect(looksLikeProject(n)).toBe(false);
  });
  it('folds region prefixes and separators', () => {
    expect(folderKey('STNW408 MARKET - x')).toBe('408 MARKET X');
    expect(folderKey('PSNW480-Brookfield')).toBe('480 BROOKFIELD');
  });
  it('reads place and client', () => {
    expect(placeOf('STNW 395 - Stuart,1120 S Division St, IA')).toEqual({ city: 'Stuart', state: 'IA' });
    expect(clientOf(`${NW}/Under Working/Clients/Brew Oil/STNW 395 - Stuart`)).toBe('Brew Oil');
    expect(clientOf(`${NW}/Under Working/Individuals/408-x`)).toBeNull();
  });
});

describe('matchProject', () => {
  const folders = [
    f(`${NW}/Under Working/Clients/BREW OIL/395 - Stuart,1120 S Division St, IA`),
    f(`${NW}/Under Working/Individiuals/408-UNITED MARKET Roodhouse 1100 S State ST IL`),
    f(`${NW}/Under Working/Individiuals/408-UNITED EXPRESS Roodhouse1100 S State ST IL`),
    f(`${NW}/Under Working/Clients/CHESTNUT/490 -121 Main Street North Southbury, CT`),
    f(`${NW}/Under Working/Individiuals/490-121 Main Street North Southbury, CT`),
  ];
  it('is sure about a clear single folder', () => {
    const r = matchProject(proj({ code: 'STNW 395', name: 'STNW 395 - Stuart,1120 S Division St, IA', dropbox_root_path: '/old/Clients/Brew Oil/STNW 395' }), folders, new Set());
    expect(r.status).toBe('sure');
    expect(r.candidates[0].path).toContain('395 - Stuart');
  });
  it('tells 408 MARKET and 408 EXPRESS apart', () => {
    expect(matchProject(proj({ code: 'STNW 408 MARKET', name: 'STNW 408 MARKET - Roodhouse, 1100 S State ST IL' }), folders, new Set()).candidates[0].path).toContain('UNITED MARKET');
    expect(matchProject(proj({ code: 'STNW 408 EXPRESS', name: 'STNW 408 EXPRESS - Roodhouse, 1100 S State ST IL' }), folders, new Set()).candidates[0].path).toContain('UNITED EXPRESS');
  });
  it('leaves two equal folders to a person', () => {
    expect(matchProject(proj({ code: 'STNW 490', name: 'STNW 490 - Southbury, CT' }), folders, new Set()).status).toBe('ambiguous');
  });
  it('reports none and linked', () => {
    expect(matchProject(proj({ code: 'STSE 500' }), folders, new Set()).status).toBe('none');
    const stored = folders[0].path_display;
    expect(matchProject(proj({ code: 'STNW 395', dropbox_root_path: stored }), folders, new Set([stored.toLowerCase()])).status).toBe('linked');
  });
});

describe('fallback roots', () => {
  const MAIN = '/TRUSTLINES/TRUST LINES DS/Supply/D-Projects/T LINES/1-Store Maker/T Lines NE Projects/Under Working/Clients/X';
  const OLD = '/TRUSTLINES/TRUST LINES DS/Supply/Projects TO Orgnaize';
  const p = { id: '1', code: 'STNE 409', name: 'STNE 409 - Briarcliff Manor,199 S Highland Ave, NY', region: 'TLINES_NE', service_line: 'store_maker', current_stage: 'production', dropbox_root_path: null };
  it('prefers the main place over the old layout', () => {
    const r = matchProject(p, [f(`${MAIN}/STNE 409 - Briarcliff`), f(`${OLD}/Work space/02 - CLIENTS/X/409 - Briarcliff`)], new Set(), [OLD]);
    expect(r.candidates).toHaveLength(1);
    expect(r.candidates[0].path).toContain('D-Projects');
  });
  it('falls back to the old layout when the main place has nothing', () => {
    const r = matchProject(p, [f(`${OLD}/Work space/02 - CLIENTS/X/409 - Briarcliff`)], new Set(), [OLD]);
    expect(r.candidates[0].path).toContain('Projects TO Orgnaize');
    expect(r.candidates[0].reasons.join(' ')).toContain('old layout');
  });
});

describe('design matching', () => {
  it('reads the deal number out of ClickUp codes', () => {
    expect(dealKey('455-NE')).toBe('455');
    expect(dealKey('STSE511')).toBe('511');
    expect(dealKey('PSNW 474')).toBe('474');
    expect(dealKey('1167')).toBe('1167');
    expect(dealKey('LUX-18')).toBe('LUX-18');
  });
  it('puts a lost deal in Deal Missed', () => {
    const D = '/TRUSTLINES/TRUST LINES DS/Design/T LINES/1-Store Maker/T Lines NE Projects';
    const deal = { id: 'o', code: '491', name: '491 - East Windsor, US Highway 130,NJ', region: 'TLINES_NE', service_line: 'store_maker', current_stage: 'closed_lost', dropbox_root_path: null };
    const folders = [f(`${D}/Deal Missed/491-East Windsor, US Highway 130,NJ`), f(`${D}/Under Working/Individiuals/491-East Windsor`)];
    expect(matchProject({ ...deal, lost: true }, folders, new Set()).candidates[0].path).toContain('Deal Missed');
    expect(matchProject({ ...deal, lost: false, current_stage: 'proposal' }, folders, new Set()).candidates[0].path).toContain('Under Working');
  });
  it('says when only the old layout had it', () => {
    const OLD = '/TRUSTLINES/TRUST LINES DS/Design/Projects TO Orgnaize';
    const deal = { id: 'o', code: '1018', name: '1018 - Huntley, IL', region: 'CVW', service_line: null, current_stage: 'proposal', dropbox_root_path: null };
    const r = matchProject(deal, [f(`${OLD}/Design Work space/USA Projects/To Organise-WORK SPACE/2-Waiting from Leads/1018-Huntley, IL`)], new Set(), [OLD]);
    expect(r.fallback).toBe(true);
  });
});

describe('organize proposal', () => {
  const MAIN = '/TRUSTLINES/TRUST LINES DS/Design/T LINES';
  it('places a client project under its client', () => {
    const src = '/X/Projects TO Orgnaize/Work space/02 - CLIENTS/My market/409 - Briarcliff';
    expect(oldLayoutClient(src)).toBe('My market');
    const p = organizePlan({ mainRoot: MAIN, serviceLine: 'store_maker', region: 'TLINES_NE', state: 'working', sources: [src] })!;
    expect(p.target).toBe(`${MAIN}/1-Store Maker/T Lines NE Projects/Under Working/Clients/My market/409 - Briarcliff`);
    expect(p.missing).toEqual([]);
  });
  it('places an individual lost deal in Deal Missed and asks for the company', () => {
    const src = '/X/Design Work space/USA Projects/Tlines NE Projects/Individual  Projects/02-Deal Missied/470-Glens Falls';
    expect(oldLayoutClient(src)).toBeNull();
    const p = organizePlan({ mainRoot: MAIN, serviceLine: null, region: 'TLINES_NE', state: 'missed', sources: [src] })!;
    expect(p.target).toBe(`${MAIN}/<company>/T Lines NE Projects/Deal Missed/Individiuals/470-Glens Falls`);
    expect(p.missing).toEqual(['company']);
  });
});
