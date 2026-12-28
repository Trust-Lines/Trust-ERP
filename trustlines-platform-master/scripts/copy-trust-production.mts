// Copy the Trust System Projects board (Projects, Missing & Extra, Direct Orders, MULTIPLIER) into
// T-ERP, accounting columns included — the same run the live sync does (lib/trust/productionSync.ts;
// the board and /api/cron/trust-sync run it on their own).
//
//   npx tsx scripts/copy-trust-production.mts --dry    # plan only, writes nothing
//   npx tsx scripts/copy-trust-production.mts          # copy what changed in Trust
//   npx tsx scripts/copy-trust-production.mts --full   # rewrite every copied row
//
// Trust System: READ ONLY — GET requests only.
import { readFileSync, existsSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
import { syncTrustProduction } from '../lib/trust/productionSync';

function loadEnvLocal() {
  if (!existsSync('.env.local')) return;
  for (const l of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
}
loadEnvLocal();

const dry = process.argv.includes('--dry');
const full = process.argv.includes('--full');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

const r = await syncTrustProduction(db, { dry, full });
console.log(JSON.stringify(r, null, 2));
if (!r.ok) process.exit(1);
if (!dry) {
  await db.from('audit_log').insert({ actor_id: null, action: 'production.trust_synced', resource: 'production_items', new_value: { by: 'script', full, ...r } });
}
