import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { dashboardOnlyPathAllowed } from '@/lib/permissions/dashboardOnly';

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // getClaims() verifies the JWT signature (locally with asymmetric signing keys, otherwise via
  // the Auth server) and refreshes an expired session — same guarantees as getUser() without a
  // network round trip on every single click.
  const { pathname } = request.nextUrl;
  // The mobile app calls /api/* with `Authorization: Bearer <jwt>` instead of cookies; the same
  // signature/expiry check applies to that token.
  const authHeader = request.headers.get('authorization') ?? '';
  const bearer = pathname.startsWith('/api/') && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim() || undefined
    : undefined;

  const { data: claimsData } = await supabase.auth.getClaims(bearer);
  const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null;

  const publicPaths = ['/login', '/tlines-login', '/trustlines-login', '/auth/callback', '/auth/set-password', '/auth/forgot-password', '/api/auth/forgot-password', '/review', '/survey', '/unsubscribe', '/quote', '/contract', '/install/', '/video-upload/', '/item/', '/api/public', '/api/cron', '/api/dropbox/webhook', '/api/clickup/webhook'];
  // A whole path segment only: '/quote' opens /quote and /quote/<token>, never a future /quotes page.
  const isPublic = publicPaths.some(p => p.endsWith('/') ? pathname.startsWith(p) : pathname === p || pathname.startsWith(`${p}/`));

  // An expired / forged mobile token gets a 401 the app can act on, not the web login page.
  if (!user && bearer && !isPublic) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // The Trust System proxy answers like an API (401), not with a login page redirect.
  if (!user && pathname.startsWith('/api/trust/')) {
    return NextResponse.json({ statusCode: 401, message: 'Sign in to T-ERP' }, { status: 401 });
  }

  // An IT item's QR label points at /it/items/<id>: without an account it opens the item's public
  // page (/item/<id>) instead of the login screen.
  const qrItem = !user && /^\/it\/items\/[0-9a-f-]{36}\/?$/i.test(pathname);
  if (qrItem) {
    const itemUrl = request.nextUrl.clone();
    itemUrl.pathname = `/item/${pathname.split('/')[3]}`;
    itemUrl.search = '';
    return NextResponse.redirect(itemUrl);
  }

  // "View as person" (lib/viewAs.ts) is read-only: no API call may change anything while it is
  // on, so nothing is saved in the viewed person's name. Only switching it off is let through.
  if (user && request.cookies.get('tl_view_as_user')?.value && pathname.startsWith('/api/')
    && !['GET', 'HEAD', 'OPTIONS'].includes(request.method) && pathname !== '/api/view-as' && pathname !== '/api/auth/signout') {
    return NextResponse.json({ error: 'Read-only while viewing as someone else — exit View as person to make changes' }, { status: 403 });
  }

  if (!user && !isPublic) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    return NextResponse.redirect(loginUrl);
  }

  // "Dashboard only" people (migration 168, Team → Dashboard only): every page but the Dashboard
  // sends them back to it. API routes keep their own permission checks.
  if (user && !isPublic && !dashboardOnlyPathAllowed(pathname)) {
    const { data: prof, error: profErr } = await supabase
      .from('profiles').select('dashboard_only').eq('id', user.id).maybeSingle();
    if (!profErr && (prof as { dashboard_only?: boolean } | null)?.dashboard_only === true) {
      const dashUrl = request.nextUrl.clone();
      dashUrl.pathname = '/dashboard';
      dashUrl.search = '';
      const res = NextResponse.redirect(dashUrl);
      supabaseResponse.cookies.getAll().forEach(c => res.cookies.set(c));
      return res;
    }
  }

  if (user && pathname === '/login') {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = '/home';
    return NextResponse.redirect(homeUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
