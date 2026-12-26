import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import type { Database } from '@/types/supabase';

/**
 * Middleware untuk server-side route protection.
 * Menggantikan ProtectedRoute yang hanya client-side (bisa di-bypass via DevTools).
 *
 * Alur:
 * 1. Skip static assets dan path publik (offline, API auth)
 * 2. Bypass rotasi token untuk background prefetch & RSC Next.js (mencegah cookie desync)
 * 3. Delegasi otorisasi API ke endpoint auth-guard masing-masing
 * 4. Cek user Supabase via getUser() untuk navigasi halaman penuh (auto-refresh sesi via cookie)
 * 5. Redirect ke /dashboard jika sudah login saat mengakses /login
 * 6. Redirect ke /login jika belum login saat mengakses route proteksi
 */

const PUBLIC_PATHS = [
  '/offline',
  '/api/auth',
  '/api/security/csp-report',
  '/_next',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/manifest.json',
  '/sw.js',
  '/workbox-',
];

const STATIC_PUBLIC_PREFIXES = [
  '/_next',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/manifest.json',
  '/sw.js',
  '/workbox-',
];

const API_VARY_HEADER = 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site';
const ALLOWED_FETCH_SITES = new Set(['same-origin', 'none']);
const REPORTING_ENDPOINTS_HEADER = 'csp-endpoint="/api/security/csp-report"';

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname.startsWith(path));
}

function buildEnforcedCspHeader(): string {
  const supabaseHost = getSupabaseHost();
  const scriptSrc =
    process.env.NODE_ENV === 'production'
      ? "script-src 'self' 'unsafe-inline'"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  return (
    [
      "default-src 'self'",
      "base-uri 'none'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "worker-src 'self' blob:",
      `connect-src 'self' https://${supabaseHost} wss://${supabaseHost} https://vitals.vercel-insights.com https://va.vercel-scripts.com`,
    ].join('; ') + ';'
  );
}

function withEnforcedCsp(res: NextResponse): NextResponse {
  res.headers.set('Content-Security-Policy', buildEnforcedCspHeader());
  return res;
}

function withApiVary(res: NextResponse): NextResponse {
  res.headers.set('Vary', API_VARY_HEADER);
  return withEnforcedCsp(res);
}

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

function getSupabaseHost(): string {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!rawUrl) {
    return '*.supabase.co';
  }
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return '*.supabase.co';
  }
}

function buildCspReportOnlyHeader(nonce: string): string {
  const supabaseHost = getSupabaseHost();
  return (
    [
      "default-src 'self'",
      "base-uri 'none'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      `script-src 'nonce-${nonce}' 'strict-dynamic' 'report-sample'`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "worker-src 'self' blob:",
      `connect-src 'self' https://${supabaseHost} wss://${supabaseHost} https://vitals.vercel-insights.com https://va.vercel-scripts.com`,
      'report-to csp-endpoint',
    ].join('; ') + ';'
  );
}

interface PageCspContext {
  nonce: string;
  header: string;
}

function createPageCspContext(isPrefetch: boolean): PageCspContext | null {
  if (isPrefetch) {
    return null;
  }
  const nonce = generateNonce();
  return {
    nonce,
    header: buildCspReportOnlyHeader(nonce),
  };
}

function createPageNextResponse(
  request: NextRequest,
  pageCsp: PageCspContext | null,
): NextResponse {
  if (!pageCsp) {
    return NextResponse.next({ request });
  }
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', pageCsp.nonce);
  // Set `Content-Security-Policy` di request headers (bukan di response headers halaman) karena:
  // 1. Next.js `app-render.js` membaca `content-security-policy || content-security-policy-report-only`.
  // 2. `resolve-routes.js:428` menyalin header response middleware ke `req.headers`, sehingga
  //    menaruh CSP statis tanpa nonce di response halaman akan menimpa nonce request header.
  // 3. CSP statis dipindahkan dari next.config.ts agar tidak bentrok di layer routing Edge Vercel;
  //    setelah Vercel terverifikasi 27/27 nonce, Report-Only siap dipromosikan ke enforced CSP.
  requestHeaders.set('Content-Security-Policy', pageCsp.header);
  requestHeaders.set('Content-Security-Policy-Report-Only', pageCsp.header);
  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set('Reporting-Endpoints', REPORTING_ENDPOINTS_HEADER);
  response.headers.set('Content-Security-Policy-Report-Only', pageCsp.header);
  return response;
}

function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some((c) => c.name.includes('-auth-token') || c.name.includes('supabase'));
}

function buildLoginRedirect(
  request: NextRequest,
  pathname: string,
  sourceResponse?: NextResponse,
): NextResponse {
  const loginUrl = new URL('/login', request.url);
  // Validasi path sebelum set ke param (cegah open redirect)
  const safeRedirect =
    pathname.startsWith('/') && !pathname.startsWith('//') ? pathname : '/dashboard';
  loginUrl.searchParams.set('redirectTo', safeRedirect);

  const redirectResponse = NextResponse.redirect(loginUrl);
  sourceResponse?.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie.name, cookie.value, cookie);
  });
  return redirectResponse;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Deteksi Next.js background prefetch request sebelum merespons halaman
  // PENTING: Browser mengabaikan Set-Cookie pada request prefetch.
  // Jika token dirotasi pada prefetch, refresh token lama akan hangus di Supabase.
  // Karena itu pada prefetch kita tetap memverifikasi klaim JWT dengan setAll() no-op (tanpa rotasi cookie).
  const isPrefetch =
    request.headers.get('next-router-prefetch') === '1' ||
    request.headers.get('purpose') === 'prefetch' ||
    request.headers.get('x-middleware-prefetch') === '1';

  // 1. Lewati static assets dan path publik tanpa overhead session check
  if (isPublicPath(pathname)) {
    if (pathname.startsWith('/api/')) {
      return withApiVary(NextResponse.next({ request }));
    }
    const isStaticAsset = STATIC_PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
    if (!isStaticAsset) {
      return createPageNextResponse(request, createPageCspContext(isPrefetch));
    }
    return withEnforcedCsp(NextResponse.next({ request }));
  }

  // 2. Tangani rute /api/* (selain /api/auth dan /api/security/csp-report yang sudah dilewati di PUBLIC_PATHS)
  // Validasi Fetch Metadata (`Sec-Fetch-Site`) sebelum auth/cookie check untuk mencegah CSRF lintas-situs
  // sambil tetap mengizinkan klien non-browser (POS Desktop/Android, pg_net webhook, WA Bridge, curl).
  if (pathname.startsWith('/api/')) {
    const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
    if (secFetchSite && !ALLOWED_FETCH_SITES.has(secFetchSite)) {
      return withApiVary(NextResponse.json({ error: 'Forbidden' }, { status: 403 }));
    }

    const hasAuthHeader = Boolean(request.headers.get('authorization'));
    const hasWebhookSecret = Boolean(request.headers.get('x-webhook-secret'));
    const hasWaBridgeSecret = Boolean(request.headers.get('x-wa-bridge-secret'));

    if (!hasSupabaseAuthCookie(request) && !hasAuthHeader && !hasWebhookSecret && !hasWaBridgeSecret) {
      return withApiVary(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
    }
    return withApiVary(NextResponse.next({ request }));
  }

  // 4. Cek cepat keberadaan cookie auth Supabase sebelum inisialisasi client / network call
  const hasAuthCookie = hasSupabaseAuthCookie(request);

  if (!hasAuthCookie) {
    if (pathname === '/login') {
      return createPageNextResponse(request, createPageCspContext(isPrefetch));
    }
    return buildLoginRedirect(request, pathname);
  }

  // 5. Inisialisasi response untuk menangani cookie refresh sekaligus meneruskan nonce CSP ke SSR
  const pageCsp = createPageCspContext(isPrefetch);
  let response = createPageNextResponse(request, pageCsp);

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      console.error('[Middleware] Supabase URL atau Anon Key tidak ditemukan di environment');
      return new NextResponse('Service Unavailable', { status: 503 });
    }

    const supabase = createServerClient<Database>(
      supabaseUrl,
      supabaseAnonKey,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            // Jangan rotasi cookie saat background prefetch agar tidak memicu refresh_token_not_found
            if (isPrefetch) {
              return;
            }
            // Update request cookies untuk downstream Server Components
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            // Buat response baru dengan request yang sudah diperbarui (cookie + nonce CSP)
            response = createPageNextResponse(request, pageCsp);
            // Pasang cookie baru ke response
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options),
            );
          },
        },
      },
    );

    // Gunakan getClaims() (verifikasi JWT lokal via JWKS jika asymmetric, atau fallback
    // getUser() jika symmetric) sekaligus auto-refresh token expired via getSession() -> setAll().
    const { data: claimsData, error } = await supabase.auth.getClaims();
    const isAuthenticated = Boolean(claimsData?.claims?.sub);

    // Jika user mengakses halaman login
    if (pathname === '/login') {
      if (isAuthenticated) {
        // User sudah terautentikasi, alihkan langsung ke dashboard
        const dashboardUrl = new URL('/dashboard', request.url);
        const redirectResponse = NextResponse.redirect(dashboardUrl);
        response.cookies.getAll().forEach((cookie) => {
          redirectResponse.cookies.set(cookie.name, cookie.value, cookie);
        });
        return redirectResponse;
      }
      // User belum login, izinkan akses ke /login
      return response;
    }

    // Fail-closed: tidak ada klaim sesi yang valid atau terjadi error → redirect ke login
    if (error || !isAuthenticated) {
      return buildLoginRedirect(request, pathname, response);
    }

    return response;
  } catch (err) {
    console.error('[Middleware] Error checking auth:', err);
    if (pathname === '/login') {
      return createPageNextResponse(request, pageCsp);
    }
    return buildLoginRedirect(request, pathname);
  }
}

export const config = {
  // Jalankan middleware untuk semua route kecuali static files dan API yang tidak butuh auth
  matcher: [
    /*
     * Match semua path kecuali:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico
     * - File ekstensi umum (png, jpg, svg, dll.)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
