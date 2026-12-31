import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePage } from '@/lib/permissions/requirePage';
import { ProspectsTrashClient, type ProspectTrashRow, type NeedTrashRow } from '@/components/platform/marketing/ProspectsTrashClient';
import { MARKETING_READ_ROLES, MARKETING_MANAGE_ROLES } from '@/lib/marketing/roles';
import type { UserRole } from '@/types/database';
import { SectionTabs } from '@/components/platform/shared/SectionTabs';
import { mergedIds } from '@/lib/marketing/mergedProspect';

const PURGE_DAYS = 30;

export default async function ProspectsTrashPage() {
  await requirePage('page.marketing_trash');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profileData } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  const userRole = (profileData as { role: UserRole } | null)?.role ?? 'marketing_pr';
  if (!MARKETING_READ_ROLES.includes(userRole)) redirect('/marketing');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;

  const cutoff = new Date(Date.now() - PURGE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  // Merged records (CRM data fixer) sit in deleted_at too but are never purged — Undo needs them.
  const purge = await admin.from('prospects').delete().lt('deleted_at', cutoff).is('merged_into_id', null);
  if (purge.error && /merged_into_id/.test(purge.error.message)) await admin.from('prospects').delete().lt('deleted_at', cutoff);
  await admin.from('prospect_needs').delete().lt('deleted_at', cutoff);

  let q = admin.from('prospects')
    .select('id, entity_type, display_name, organization_name, person_name, deleted_at, created_by, owner_id, assigned_marketing_user_id')
    .not('deleted_at', 'is', null)
    .gte('deleted_at', cutoff)
    .order('deleted_at', { ascending: false })
    .limit(500);
  if (userRole === 'marketing_pr') {
    q = q.or(`created_by.eq.${user.id},owner_id.eq.${user.id},assigned_marketing_user_id.eq.${user.id}`);
  }
  const { data: listed } = await q;
  // …and they are not shown here (restoring one would split the merged client again).
  const merged = await mergedIds(admin, ((listed ?? []) as { id: string }[]).map(r => r.id));
  const data = ((listed ?? []) as { id: string }[]).filter(r => !merged.has(r.id));

  const now = Date.now();
  const rows: ProspectTrashRow[] = ((data ?? []) as Record<string, unknown>[]).map(r => {
    const deletedAt = r.deleted_at as string;
    const ageDays = Math.floor((now - new Date(deletedAt).getTime()) / 86_400_000);
    return {
      id: r.id as string,
      display_name: r.display_name as string,
      entity_type: r.entity_type as string,
      deleted_at: deletedAt,
      deleted_by: null,
      daysLeft: Math.max(0, PURGE_DAYS - ageDays),
    };
  });

  // Needs (and the Potentials/Opportunities cascade-trashed with them) get deleted
  // individually from a Contact's own Needs tab — that Contact usually stays active. Only
  // show those here; a Need whose Contact is ALSO in the trash is already covered by
  // restoring the Contact itself (its restore endpoint brings the Need back too), so
  // listing it separately here would just be a confusing duplicate.
  let nq = admin.from('prospect_needs')
    .select('id, prospect_id, title, classification, deleted_at, created_by')
    .not('deleted_at', 'is', null)
    .gte('deleted_at', cutoff)
    .order('deleted_at', { ascending: false })
    .limit(500);
  if (userRole === 'marketing_pr') {
    nq = nq.eq('created_by', user.id);
  }
  const { data: needData } = await nq;
  const needRows = (needData ?? []) as { id: string; prospect_id: string; title: string; classification: string; deleted_at: string }[];

  const prospectIds = [...new Set(needRows.map(n => n.prospect_id))];
  const { data: parents } = prospectIds.length
    ? await admin.from('prospects').select('id, display_name, deleted_at').in('id', prospectIds)
    : { data: [] as { id: string; display_name: string; deleted_at: string | null }[] };
  const parentById = new Map(((parents ?? []) as { id: string; display_name: string; deleted_at: string | null }[]).map(p => [p.id, p]));

  const visibleNeeds = needRows.filter(n => { const parent = parentById.get(n.prospect_id); return parent && !parent.deleted_at; });

  // There is no deleted_by column — "Deleted by" comes from the latest trash audit entry.
  const resources = [
    ...rows.map(r => `prospect:${r.id}`),
    ...visibleNeeds.map(n => `prospect_need:${n.id}`),
  ];
  const deletedByResource = new Map<string, string>();
  if (resources.length) {
    const { data: logs } = await admin.from('audit_log')
      .select('actor_id, resource, created_at')
      .in('action', ['prospect.trashed', 'need.trashed'])
      .in('resource', resources)
      .order('created_at', { ascending: false });
    const latest = new Map<string, string>();
    for (const l of (logs ?? []) as { actor_id: string | null; resource: string }[]) {
      if (l.actor_id && !latest.has(l.resource)) latest.set(l.resource, l.actor_id);
    }
    const actorIds = [...new Set(latest.values())];
    const { data: actors } = actorIds.length
      ? await admin.from('profiles').select('id, full_name').in('id', actorIds)
      : { data: [] as { id: string; full_name: string | null }[] };
    const nameById = new Map(((actors ?? []) as { id: string; full_name: string | null }[]).map(a => [a.id, a.full_name ?? '']));
    for (const [resource, actorId] of latest) {
      const name = nameById.get(actorId);
      if (name) deletedByResource.set(resource, name);
    }
  }
  for (const r of rows) r.deleted_by = deletedByResource.get(`prospect:${r.id}`) ?? null;

  const needRowsOut: NeedTrashRow[] = visibleNeeds
    .map(n => {
      const ageDays = Math.floor((now - new Date(n.deleted_at).getTime()) / 86_400_000);
      return {
        id: n.id,
        prospect_id: n.prospect_id,
        prospect_name: parentById.get(n.prospect_id)?.display_name ?? 'Unknown Contact',
        title: n.title,
        classification: n.classification,
        deleted_at: n.deleted_at,
        deleted_by: deletedByResource.get(`prospect_need:${n.id}`) ?? null,
        daysLeft: Math.max(0, PURGE_DAYS - ageDays),
      };
    });

  return (
    <div className="main-inner">
      <SectionTabs group="trash" current="/marketing/prospects/trash" />
      <ProspectsTrashClient rows={rows} needRows={needRowsOut} canPurge={MARKETING_MANAGE_ROLES.includes(userRole)} purgeDays={PURGE_DAYS} />
    </div>
  );
}
