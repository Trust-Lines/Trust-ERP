import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';

const READ_ONLY_ERROR = { message: 'Read-only while viewing as someone else — exit View as person to make changes', code: 'VIEW_AS_READ_ONLY' };

/** "View as person" is on (lib/viewAs.ts sets this readable flag next to its httpOnly cookie). */
function viewingAsPerson(): boolean {
  return typeof document !== 'undefined' && /(?:^|;\s*)tl_view_as_ro=1(?:;|$)/.test(document.cookie);
}

export function createClient() {
  const client = createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
  // While a GM views as someone else, browser writes would be saved with the GM's own session:
  // refuse them like the API does (middleware.ts). Reads are untouched.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = client as any;
  const from = c.from.bind(c);
  c.from = (table: string) => {
    const qb = from(table);
    if (!viewingAsPerson()) return qb;
    for (const op of ['insert', 'update', 'upsert', 'delete']) {
      qb[op] = () => {
        const refused = Promise.resolve({ data: null, error: READ_ONLY_ERROR, count: null, status: 403, statusText: 'Forbidden' });
        // Chainable like a query (.select().single() / .eq()) and awaitable.
        const chain: Record<string, unknown> = {};
        const self = new Proxy(chain, {
          get: (_t, k) => (k === 'then' ? refused.then.bind(refused) : k === 'catch' ? refused.catch.bind(refused) : () => self),
        });
        return self;
      };
    }
    return qb;
  };
  return client;
}
