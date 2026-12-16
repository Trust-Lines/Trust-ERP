import { cleanDays, type TimelineSetting } from '@/lib/board/timeline';

/** The table isn't there yet (migration 176 not run). */
export function timelinesNotReady(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /board_timelines/.test(error.message ?? ''));
}

/** Every project someone changed, by board key — empty (default plans) before migration 176. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadTimelineSettings(admin: any): Promise<Map<string, TimelineSetting>> {
  const { data, error } = await admin.from('board_timelines').select('item_key, priority, days').limit(5000);
  if (error) {
    if (!timelinesNotReady(error)) console.error('[board timelines] could not be read:', error.message);
    return new Map();
  }
  return new Map(((data ?? []) as { item_key: string; priority: boolean; days: unknown }[])
    .map(r => [r.item_key, { priority: r.priority === true, days: cleanDays(r.days) }]));
}
