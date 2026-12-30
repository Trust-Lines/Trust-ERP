// A project's production rows straight from the Trust System (GET /projects/:id/items) — the
// dashboard card's Production table reads them live, so its dates (STD, ETD, RTD, RTR, RDY, FTD, SND),
// statuses and containers are always what the Trust System has (docs/T-ERP-INTEGRATION.md: the data
// lives there; we read it, we don't copy it). Read-only. Null when the Trust System can't be reached
// or doesn't have the number — the card then falls back to our own production rows.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { loadTrustProjects, trustConnection } from './board';
import { projectNumber } from '@/lib/keyClients/match';

export interface TrustRow {
  id: string; type: string | null; orderType: string | null; status: string | null; statusNote: string | null; description: string | null;
  pfCode: string | null; pfSignStatus: string | null; poSignStatus: string | null; vendor: { name?: string | null } | null;
  std: string | null; etd: string | null; rtd: string | null; rtr: string | null; rdy: string | null; ftd: string | null; snd: string | null;
  containerNo: string | null; containerDate: string | null;
  pfUsd: number | string | null; pfTl: number | string | null; poUsd: number | string | null; invoice: number | string | null; invoiceTl: number | string | null;
  invoiceNumber: string | null; invoiceDate: string | null;
  paidUsd1: number | string | null; paidUsd2: number | string | null; paidTl1: number | string | null; paidTl2: number | string | null;
  deletedAt: string | null;
}

export async function loadTrustRowsByNumber(no: string | null): Promise<TrustRow[] | null> {
  if (!no) return null;
  const conn = trustConnection();
  if ('error' in conn) return null;
  try {
    const { projects } = await loadTrustProjects({ includeDone: true });
    // The exact number first ("12P-R": its digits alone are shared by 12P-G / 12P-W …).
    const p = projects.find(x => x.projectNo.trim().toUpperCase() === no.trim().toUpperCase()) ?? projects.find(x => projectNumber(x.projectNo) === no);
    if (!p) return null;
    const res = await fetch(`${conn.base}/projects/${encodeURIComponent(p.id)}/items`, {
      headers: { 'X-API-Key': conn.key }, cache: 'no-store', signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const body = await res.json() as any;
    const rows = (Array.isArray(body) ? body : body?.data ?? body?.items ?? []) as TrustRow[];
    return rows.filter(r => !r.deletedAt);
  } catch {
    return null;
  }
}
