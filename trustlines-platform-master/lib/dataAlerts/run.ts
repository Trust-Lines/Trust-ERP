// Data alerts (migration 169): run every check, keep data_alerts in step and tell the General
// Managers about new problems. Called daily by /api/cron/data-alerts and by "Check now" on the
// Data Alerts page. Reads only; the one write is data_alerts (+ bell notifications).

/* eslint-disable @typescript-eslint/no-explicit-any */

import { duplicateDealNumbers, placedWithoutSource, type DealRow, type FoundAlert } from './checks';
import { BOARD_STAGE_LABEL, isBoardStage } from '@/lib/board/stageOverride';
import { loadTrustProjects } from '@/lib/trust/board';
import { projectNumber } from '@/lib/keyClients/match';
import { quickViewLink } from '@/lib/marketing/quickViewLink';
import { notifyUsers, usersWithRoles } from '@/lib/events/notify';

const PAGE = 1000;

async function allRows(admin: any, table: string, cols: string, filter: (q: any) => any): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; from < 20 * PAGE; from += PAGE) {
    const { data, error } = await filter(admin.from(table).select(cols)).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
    if ((data ?? []).length < PAGE) break;
  }
  return out;
}

async function loadDeals(admin: any): Promise<DealRow[]> {
  const cols = 'id, title, brand, external_stage_label, external_project_code, external_created_at, created_at';
  const [opps, pots] = await Promise.all([
    allRows(admin, 'opportunities', `${cols}, stage`, q => q.is('deleted_at', null).not('external_project_code', 'is', null)),
    allRows(admin, 'prospect_potentials', `${cols}, status`, q => q.is('deleted_at', null).not('external_project_code', 'is', null)),
  ]);
  const row = (kind: 'opportunity' | 'potential', d: any): DealRow => ({
    id: d.id, kind, code: d.external_project_code, title: d.title, brand: d.brand,
    stage: kind === 'opportunity' ? d.stage : d.status, stageLabel: d.external_stage_label ?? null,
    createdAt: d.external_created_at ?? d.created_at ?? null, href: quickViewLink(kind, d.id),
  });
  return [...opps.map(d => row('opportunity', d)), ...pots.map(d => row('potential', d))];
}

/** Every problem the checks find now. A check whose data couldn't be read is listed in `skipped`. */
export async function collectAlerts(admin: any): Promise<{ found: FoundAlert[]; ran: string[]; skipped: string[] }> {
  const found: FoundAlert[] = [];
  const ran: string[] = [];
  const skipped: string[] = [];
  const deals = await loadDeals(admin);

  found.push(...duplicateDealNumbers(deals));
  ran.push('duplicate_deal_number');

  // PM-placed projects nobody else knows. Needs the Trust System; skipped (not resolved) without it.
  const { data: placedRows, error: placedErr } = await admin.from('board_stage_overrides').select('project_no, stage, set_at').limit(5000);
  // Placed on purpose from "Won deals — no project" (migration 172): known to have no other source.
  const { data: decidedRows } = await admin.from('won_deal_decisions').select('project_no').eq('decision', 'placed').limit(5000);
  const placedOnPurpose = new Set(((decidedRows ?? []) as { project_no: string }[]).map(r => r.project_no));
  const trust = await loadTrustProjects({ includeDone: true });
  if (placedErr || trust.error) {
    skipped.push('placed_without_source');
  } else {
    const projects = await allRows(admin, 'projects', 'code', q => q.is('deleted_at', null));
    const dealByNo = new Map<string, DealRow>();
    // A won deal names the job best; else any deal with the number.
    for (const d of [...deals].sort((a, b) => Number(b.stage === 'closed_won') - Number(a.stage === 'closed_won'))) {
      const no = projectNumber(d.code);
      if (no && !dealByNo.has(no)) dealByNo.set(no, d);
    }
    found.push(...placedWithoutSource({
      placed: (placedRows ?? []).filter((r: any) => isBoardStage(r.stage) && !placedOnPurpose.has(r.project_no)).map((r: any) => ({
        projectNo: r.project_no, stage: r.stage, stageLabel: BOARD_STAGE_LABEL[r.stage as keyof typeof BOARD_STAGE_LABEL], setAt: r.set_at,
      })),
      trustNos: new Set(trust.projects.map(p => projectNumber(p.projectNo)).filter((n): n is string => !!n)),
      appNos: new Set(projects.map((p: any) => projectNumber(p.code)).filter((n: string | null): n is string => !!n)),
      dealByNo,
    }));
    ran.push('placed_without_source');
  }
  return { found, ran, skipped };
}

export interface RunReport { found: number; opened: number; resolved: number; notified: number; skipped: string[] }

export async function runDataAlerts(admin: any): Promise<RunReport> {
  const { found, ran, skipped } = await collectAlerts(admin);
  const now = new Date().toISOString();

  const { data: existingRows, error } = await admin.from('data_alerts')
    .select('id, check_key, subject_key, fingerprint, resolved_at, dismissed_at').in('check_key', ran);
  if (error) throw new Error(/data_alerts/.test(error.message) ? 'Run migration 169_data_alerts.sql in Supabase first.' : error.message);
  const existing = new Map<string, any>((existingRows ?? []).map((r: any) => [`${r.check_key}|${r.subject_key}`, r]));

  const opened: FoundAlert[] = [];
  const seen = new Set<string>();
  for (const a of found) {
    const key = `${a.check}|${a.subject}`;
    seen.add(key);
    const prev = existing.get(key);
    const content = { severity: a.severity, title: a.title, body: a.body, details: a.details, fingerprint: a.fingerprint, last_seen_at: now };
    if (!prev) {
      const { error: insErr } = await admin.from('data_alerts').insert({ check_key: a.check, subject_key: a.subject, ...content });
      if (!insErr) opened.push(a);
      continue;
    }
    // Back after it was fixed, or something new on a dismissed one → open again and tell.
    const reopen = !!prev.resolved_at || (!!prev.dismissed_at && prev.fingerprint !== a.fingerprint);
    await admin.from('data_alerts').update({
      ...content,
      ...(reopen ? { resolved_at: null, dismissed_at: null, dismissed_by: null, first_seen_at: now } : {}),
    }).eq('id', prev.id);
    if (reopen) opened.push(a);
  }

  // What the checks no longer find is fixed.
  const gone = (existingRows ?? []).filter((r: any) => !r.resolved_at && !seen.has(`${r.check_key}|${r.subject_key}`)).map((r: any) => r.id);
  if (gone.length) await admin.from('data_alerts').update({ resolved_at: now }).in('id', gone);

  let notified = 0;
  if (opened.length) {
    const gms = await usersWithRoles(admin, ['general_manager']);
    if (opened.length <= 5) {
      for (const a of opened) {
        notified += (await notifyUsers(admin, { userIds: gms, projectId: null, type: 'data_alert', title: a.title, body: a.body, link: '/data-alerts' })).length;
      }
    } else {
      const high = opened.filter(a => a.severity === 'high').length;
      notified += (await notifyUsers(admin, {
        userIds: gms, projectId: null, type: 'data_alert',
        title: `${opened.length} new data problems found`,
        body: `${high ? `${high} need attention. ` : ''}e.g. ${opened.slice(0, 3).map(a => a.title).join(' · ')}`,
        link: '/data-alerts',
      })).length;
    }
  }
  return { found: found.length, opened: opened.length, resolved: gone.length, notified, skipped };
}
