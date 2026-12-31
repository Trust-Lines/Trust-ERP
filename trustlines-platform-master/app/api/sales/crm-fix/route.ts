import { NextResponse } from 'next/server';
import { requireApiPage } from '@/lib/permissions/requireApi';
import { logAudit } from '@/lib/audit/log';
import { FixError, linkPartner, mergeClients, setBrand, undoFix, unlinkPartner } from '@/lib/sales/crmFix';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
const isKey = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 200 && (/^id:/.test(v) ? UUID.test(v.slice(3)) : /^[a-z0-9]+$/.test(v));

// Sales → Clients & Leads → Fix data. Service-role writes behind the Roles-page switch edit.crm_fix.
// Body: { action: 'merge_clients', into, from[], name, contacts[], primary[] } | { action: 'set_brand', keys[], name }
//     | { action: 'link_partner', client, partner, role } | { action: 'unlink_partner', id } | { action: 'undo', id }
export async function POST(req: Request) {
  const { user, admin, deny } = await requireApiPage('edit.crm_fix');
  if (deny) return deny;

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }); }

  try {
    if (body.action === 'merge_clients') {
      const from = Array.isArray(body.from) ? [...new Set(body.from)] : [];
      if (!isId(body.into) || !from.length || from.length > 50 || !from.every(isId)) {
        return NextResponse.json({ error: 'Pick the record to keep and the ones to merge' }, { status: 400 });
      }
      const name = typeof body.name === 'string' ? body.name.slice(0, 200) : '';
      const raw = Array.isArray(body.contacts) ? body.contacts.slice(0, 20) : [];
      const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null);
      const contacts = raw.map(c => (c && typeof c === 'object' ? c as Record<string, unknown> : {}))
        .map(c => ({ name: str(c.name), email: str(c.email), phone: str(c.phone), primary: c.primary === true }))
        .filter((c): c is { name: string; email: string | null; phone: string | null; primary: boolean } => !!c.name);
      let primary: string[] | null = null;
      if (body.primary !== undefined && body.primary !== null) {
        if (!Array.isArray(body.primary) || body.primary.length > 50 || !body.primary.every(isId)) {
          return NextResponse.json({ error: 'Bad primary contacts' }, { status: 400 });
        }
        primary = [...new Set(body.primary as string[])];
      }
      const r = await mergeClients(admin, user.id, { into: body.into, from: from as string[], name, contacts, primary });
      await logAudit({ actorId: user.id, action: 'crm.clients_merged', resource: `prospect ${body.into} ← ${from.join(', ')}${name ? ` as "${name}"` : ''}${contacts.length ? `, +${contacts.length} contact(s)` : ''} (fix ${r.merge_id})` });
      return NextResponse.json(r);
    }
    if (body.action === 'set_brand') {
      const keys = Array.isArray(body.keys) ? [...new Set(body.keys)] : [];
      if (!keys.length || keys.length > 50 || !keys.every(isKey) || typeof body.name !== 'string') {
        return NextResponse.json({ error: 'Pick the brands and write the name' }, { status: 400 });
      }
      const r = await setBrand(admin, user.id, { keys: keys as string[], name: body.name.slice(0, 200) });
      await logAudit({ actorId: user.id, action: 'crm.brand_set', resource: `brand "${body.name}" on ${r.count} records (was: ${r.spellings.join(' / ') || '—'}) (fix ${r.merge_id})` });
      return NextResponse.json(r);
    }
    if (body.action === 'link_partner') {
      const role = body.role === 'contractor' || body.role === 'other' ? body.role : 'architect';
      if (!isId(body.client) || !isId(body.partner)) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
      const r = await linkPartner(admin, user.id, { client: body.client, partner: body.partner, role });
      if (!r.existed) await logAudit({ actorId: user.id, action: 'crm.partner_linked', resource: `prospect ${body.client} ↔ ${role} ${body.partner} (link ${r.id})` });
      return NextResponse.json(r);
    }
    if (body.action === 'unlink_partner') {
      if (!isId(body.id)) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
      const r = await unlinkPartner(admin, body.id);
      await logAudit({ actorId: user.id, action: 'crm.partner_unlinked', resource: `prospect ${r.prospect_id} ↔ ${r.partner_prospect_id} (link ${body.id})` });
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'undo') {
      if (!isId(body.id)) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
      await undoFix(admin, user.id, body.id);
      await logAudit({ actorId: user.id, action: 'crm.fix_undone', resource: `fix ${body.id}` });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    if (e instanceof FixError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: e instanceof Error ? e.message : 'The fix failed' }, { status: 500 });
  }
}
