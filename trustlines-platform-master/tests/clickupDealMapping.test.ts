import { describe, expect, it } from 'vitest';
import { DEAL_SOURCES } from '@/lib/clickup/dailySync';
import { mapTaskToOpportunityCandidate } from '@/lib/clickup/importOpportunitiesMapping';
import { normalizeIndustry } from '@/lib/marketing/industry';
import { serviceLineFromIndustry } from '@/lib/regions';
import type { ClickUpTask } from '@/lib/clickup/client';

const task = (fields: Record<string, unknown>) => ({
  id: 't1', name: 'Humble, TX', description: null, status: { status: 'todo' }, date_created: '1760000000000', date_updated: '1760000000000', url: '',
  custom_fields: Object.entries(fields).map(([name, value], i) => ({ id: String(i), name, type: 'text', value })),
}) as ClickUpTask;
const map = (fields: Record<string, unknown>) => mapTaskToOpportunityCandidate(task(fields), 'TLINES_NW');

describe('ClickUp deal mapping', () => {
  it('finds the contact in the second relation field, the main one first', () => {
    expect(map({ 'Contacts  NW': [{ id: 'c2' }] }).contactExternalRef).toBe('c2');
    expect(map({ 'Contacts SE': [{ id: 'c2' }], Contact: [{ id: 'c1' }] }).contactExternalRef).toBe('c1');
    expect(map({ Contact: [], 'Contacts SE': [] }).contactExternalRef).toBeNull();
  });

  it('reads the short Industry names as the ones already in our data', () => {
    expect(map({ Industry: 'SM' })).toMatchObject({ industryRaw: 'Store Maker', serviceLine: 'store_maker' });
    expect(map({ Industry: 'DB' })).toMatchObject({ industryRaw: 'Design & Build', serviceLine: 'design_build' });
    expect(map({ Industry: 'PS' })).toMatchObject({ industryRaw: 'Premuim Store Fitout', serviceLine: 'premium_store_fitout' });
    expect([normalizeIndustry('SM'), normalizeIndustry('DB'), normalizeIndustry('PS')]).toEqual(['Store Maker', 'Design & Build', 'Premium Store Fitout']);
    expect(serviceLineFromIndustry('SM')).toBe('store_maker');
  });

  it('reads whole lists, never saved views (a view can go empty without an error)', () => {
    expect(DEAL_SOURCES.every(s => s.kind === 'list')).toBe(true);
  });
});
