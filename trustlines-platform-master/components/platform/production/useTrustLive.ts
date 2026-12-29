'use client';

import { useEffect, useRef } from 'react';
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

// Trust → T-ERP live (two-way link): listen to the Trust System's realtime channels while the board
// is open; on a change, have the server copy it over (/api/production/trust-live) and reload.
// Several changes in a row are taken together; a second pass a few seconds later catches a change
// that landed while a copy was already running.
export function useTrustLive(onChanged: () => void, enabled = true) {
  const cb = useRef(onChanged);
  useEffect(() => { cb.current = onChanged; });

  useEffect(() => {
    if (!enabled) return;
    let client: SupabaseClient | null = null;
    let channels: RealtimeChannel[] = [];
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let again: ReturnType<typeof setTimeout> | null = null;

    const pull = async () => {
      const res = await fetch('/api/production/trust-live', { method: 'POST' }).catch(() => null);
      const b = await res?.json().catch(() => null) as { changed?: number; skipped?: boolean } | null;
      if (!stopped && (b?.changed || b?.skipped)) cb.current();
    };
    const onEvent = () => {
      if (timer) clearTimeout(timer);
      if (again) clearTimeout(again);
      timer = setTimeout(() => { void pull(); }, 600);
      again = setTimeout(() => { void pull(); }, 5000);
    };

    void (async () => {
      const res = await fetch('/api/production/trust-live', { cache: 'no-store' }).catch(() => null);
      const c = await res?.json().catch(() => null) as { enabled?: boolean; url?: string; key?: string; topics?: string[] } | null;
      if (stopped || !c?.enabled || !c.url || !c.key || !c.topics?.length) return;
      client = createClient(c.url, c.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      channels = c.topics.map(t => client!.channel(t).on('broadcast', { event: 'message' }, onEvent).subscribe());
    })();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (again) clearTimeout(again);
      for (const ch of channels) void client?.removeChannel(ch);
    };
  }, [enabled]);
}
