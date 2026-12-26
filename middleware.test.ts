import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const { getClaimsMock, createServerClientMock } = vi.hoisted(() => ({
  getClaimsMock: vi.fn(),
  createServerClientMock: vi.fn(),
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: createServerClientMock,
}));

import { middleware } from './middleware';
import { POST as authLogoutPost } from '@/app/api/_handlers/auth/logout';
import { POST as cspReportPost } from '@/app/api/_handlers/security/csp-report';

function makeRequest(
  path: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    cookies?: Array<{ name: string; value: string }>;
  } = {},
) {
  const req = new NextRequest(`http://localhost:3000${path}`, {
    method: options.method,
    headers: options.headers,
  });
  for (const cookie of options.cookies ?? []) {
    req.cookies.set(cookie.name, cookie.value);
  }
  return req;
}

describe('middleware', () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-value';

    createServerClientMock.mockImplementation((_url, _key, { cookies }) => ({
      auth: {
        getClaims: async () => getClaimsMock(cookies),
      },
    }));
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it('bypasses public paths without calling Supabase', async () => {
    for (const path of [
      '/offline',
      '/api/auth/callback',
      '/api/security/csp-report',
      '/_next/static/a.js',
      '/favicon.ico',
      '/sw.js',
    ]) {
      const res = await middleware(makeRequest(path));
      expect(res.status).toBe(200);
    }
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  describe('/api/* protection', () => {
    it('returns 401 when no auth cookie, Bearer header, webhook secret, or bridge secret is present', async () => {
      const res = await middleware(makeRequest('/api/users'));
      expect(res.status).toBe(401);
      expect(res.headers.get('Vary')).toBe('Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
      await expect(res.json()).resolves.toEqual({ error: 'Unauthorized' });
    });

    it('rejects cross-site and same-site browser API requests with 403 before auth checks', async () => {
      const crossSiteRes = await middleware(
        makeRequest('/api/users', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site' },
          cookies: [{ name: 'sb-proj-auth-token', value: 'tok' }],
        }),
      );
      expect(crossSiteRes.status).toBe(403);
      expect(crossSiteRes.headers.get('Vary')).toBe(
        'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site',
      );
      await expect(crossSiteRes.json()).resolves.toEqual({ error: 'Forbidden' });

      const sameSiteRes = await middleware(
        makeRequest('/api/users', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-site' },
        }),
      );
      expect(sameSiteRes.status).toBe(403);
    });

    it('passes same-origin browser API requests through to auth check', async () => {
      const unauthSameOrigin = await middleware(
        makeRequest('/api/users', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin' },
        }),
      );
      expect(unauthSameOrigin.status).toBe(401);
      expect(unauthSameOrigin.headers.get('Vary')).toBe(
        'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site',
      );

      const authSameOrigin = await middleware(
        makeRequest('/api/users', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin' },
          cookies: [{ name: 'sb-proj-auth-token', value: 'tok' }],
        }),
      );
      expect(authSameOrigin.status).toBe(200);
      expect(authSameOrigin.headers.get('Vary')).toBe(
        'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site',
      );
    });

    it('passes through when Authorization header, x-webhook-secret, x-wa-bridge-secret, or Supabase cookie is present', async () => {
      const bearerRes = await middleware(
        makeRequest('/api/users', { headers: { authorization: 'Bearer jwt-token' } }),
      );
      expect(bearerRes.status).toBe(200);

      const webhookRes = await middleware(
        makeRequest('/api/push/notify-kasbon', { headers: { 'x-webhook-secret': 'sec' } }),
      );
      expect(webhookRes.status).toBe(200);
      expect(webhookRes.headers.get('Vary')).toBe(
        'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site',
      );

      const bridgeRes = await middleware(
        makeRequest('/api/wa-bridge/outbox', { headers: { 'x-wa-bridge-secret': 'sec' } }),
      );
      expect(bridgeRes.status).toBe(200);

      const cookieRes = await middleware(
        makeRequest('/api/print', { cookies: [{ name: 'sb-proj-auth-token', value: 'tok' }] }),
      );
      expect(cookieRes.status).toBe(200);
    });
  });

  describe('unauthenticated page requests (no auth cookie)', () => {
    it('allows /login through', async () => {
      const res = await middleware(makeRequest('/login'));
      expect(res.status).toBe(200);
      expect(createServerClientMock).not.toHaveBeenCalled();
    });

    it('redirects protected routes to /login with safe redirectTo', async () => {
      const res = await middleware(makeRequest('/dashboard'));
      expect(res.status).toBe(307);
      const location = new URL(res.headers.get('location')!);
      expect(location.pathname).toBe('/login');
      expect(location.searchParams.get('redirectTo')).toBe('/dashboard');
    });
  });

  it('returns 503 when Supabase environment variables are missing', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const res = await middleware(
      makeRequest('/dashboard', { cookies: [{ name: 'sb-proj-auth-token', value: 'abc' }] }),
    );
    expect(res.status).toBe(503);
    expect(createServerClientMock).not.toHaveBeenCalled();
  });

  describe('authenticated session & prefetch cookie safety', () => {
    it('rotates session cookies via setAll on normal navigation when claims are valid', async () => {
      getClaimsMock.mockImplementation((cookies) => {
        expect(cookies.getAll()).toEqual([{ name: 'sb-proj-auth-token', value: 'old-tok' }]);
        cookies.setAll([{ name: 'sb-proj-auth-token', value: 'new-tok', options: { path: '/' } }]);
        return Promise.resolve({ data: { claims: { sub: 'user-123' } }, error: null });
      });

      const res = await middleware(
        makeRequest('/inventory', { cookies: [{ name: 'sb-proj-auth-token', value: 'old-tok' }] }),
      );
      expect(res.status).toBe(200);
      expect(res.cookies.get('sb-proj-auth-token')?.value).toBe('new-tok');
    });

    it('keeps setAll as a no-op during prefetch while still verifying claims', async () => {
      getClaimsMock.mockImplementation((cookies) => {
        cookies.setAll([{ name: 'sb-proj-auth-token', value: 'rotated-should-ignore', options: { path: '/' } }]);
        return Promise.resolve({ data: { claims: { sub: 'user-123' } }, error: null });
      });

      const res = await middleware(
        makeRequest('/inventory', {
          headers: { 'next-router-prefetch': '1' },
          cookies: [{ name: 'sb-proj-auth-token', value: 'old-tok' }],
        }),
      );
      expect(res.status).toBe(200);
      expect(res.cookies.get('sb-proj-auth-token')).toBeUndefined();
    });

    it('rejects fake auth cookies on prefetch and redirects fail-closed to /login', async () => {
      getClaimsMock.mockResolvedValue({
        data: { claims: null },
        error: new Error('invalid token'),
      });

      const res = await middleware(
        makeRequest('/inventory', {
          headers: { purpose: 'prefetch' },
          cookies: [{ name: 'sb-proj-auth-token', value: 'forged-cookie' }],
        }),
      );
      expect(res.status).toBe(307);
      const location = new URL(res.headers.get('location')!);
      expect(location.pathname).toBe('/login');
      expect(location.searchParams.get('redirectTo')).toBe('/inventory');
    });

    it('redirects authenticated user away from /login to /dashboard preserving refreshed cookies', async () => {
      getClaimsMock.mockImplementation((cookies) => {
        cookies.setAll([{ name: 'sb-proj-auth-token', value: 'refreshed-tok', options: { path: '/' } }]);
        return Promise.resolve({ data: { claims: { sub: 'user-123' } }, error: null });
      });

      const res = await middleware(
        makeRequest('/login', { cookies: [{ name: 'sb-proj-auth-token', value: 'old-tok' }] }),
      );
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get('location')!).pathname).toBe('/dashboard');
      expect(res.cookies.get('sb-proj-auth-token')?.value).toBe('refreshed-tok');
    });

    it('allows /login when cookie exists but user is unauthenticated', async () => {
      getClaimsMock.mockResolvedValue({ data: { claims: null }, error: null });

      const res = await middleware(
        makeRequest('/login', { cookies: [{ name: 'sb-proj-auth-token', value: 'expired' }] }),
      );
      expect(res.status).toBe(200);
    });
  });

  describe('exception handling (fail-closed)', () => {
    it('redirects protected routes to /login when getClaims throws', async () => {
      getClaimsMock.mockRejectedValue(new Error('network failure'));
      const res = await middleware(
        makeRequest('/finance/ledger', {
          cookies: [{ name: 'sb-proj-auth-token', value: 'tok' }],
        }),
      );
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get('location')!).pathname).toBe('/login');
    });

    it('allows /login through when getClaims throws', async () => {
      getClaimsMock.mockRejectedValue(new Error('network failure'));
      const res = await middleware(
        makeRequest('/login', { cookies: [{ name: 'sb-proj-auth-token', value: 'tok' }] }),
      );
      expect(res.status).toBe(200);
    });
  });

  describe('CSP Report-Only & Reporting-Endpoints headers', () => {
    it('sets Reporting-Endpoints and Content-Security-Policy-Report-Only with per-request nonce on /dashboard', async () => {
      getClaimsMock.mockResolvedValue({ data: { claims: { sub: 'user-123' } }, error: null });

      const res1 = await middleware(
        makeRequest('/dashboard', { cookies: [{ name: 'sb-proj-auth-token', value: 'tok' }] }),
      );
      const res2 = await middleware(
        makeRequest('/dashboard', { cookies: [{ name: 'sb-proj-auth-token', value: 'tok' }] }),
      );

      expect(res1.status).toBe(200);
      expect(res1.headers.get('Reporting-Endpoints')).toBe(
        'csp-endpoint="/api/security/csp-report"',
      );

      const csp1 = res1.headers.get('Content-Security-Policy-Report-Only') ?? '';
      const csp2 = res2.headers.get('Content-Security-Policy-Report-Only') ?? '';
      expect(csp1).toContain("default-src 'self'");
      expect(csp1).toContain("base-uri 'none'");
      expect(csp1).toContain("object-src 'none'");
      expect(csp1).toContain("frame-ancestors 'none'");
      expect(csp1).toContain("form-action 'self'");
      expect(csp1).toContain("'strict-dynamic' 'report-sample'");
      expect(csp1).toContain("worker-src 'self' blob:");
      expect(csp1).toContain('https://example.supabase.co wss://example.supabase.co');
      expect(csp1).toContain('report-to csp-endpoint;');

      const nonce1 = csp1.match(/'nonce-([^']+)'/)?.[1];
      const nonce2 = csp2.match(/'nonce-([^']+)'/)?.[1];
      expect(nonce1).toBeTruthy();
      expect(nonce2).toBeTruthy();
      expect(nonce1).not.toBe(nonce2);

      expect(res1.headers.get('x-middleware-request-x-nonce')).toBe(nonce1);
      expect(res1.headers.get('x-middleware-request-content-security-policy')).toBe(csp1);
      expect(res1.headers.get('x-middleware-request-content-security-policy-report-only')).toBe(
        csp1,
      );
      expect(res1.headers.get('Content-Security-Policy')).toBeNull();
      expect(res2.headers.get('x-middleware-request-x-nonce')).toBe(nonce2);
      expect(res2.headers.get('x-middleware-request-content-security-policy')).toBe(csp2);
    });

    it('preserves forwarded CSP nonce request headers when Supabase refreshes cookies', async () => {
      getClaimsMock.mockImplementation(async (cookies) => {
        cookies.setAll([
          { name: 'sb-proj-auth-token', value: 'refreshed-tok', options: { path: '/' } },
        ]);
        return { data: { claims: { sub: 'user-123' } }, error: null };
      });

      const res = await middleware(
        makeRequest('/inventory', { cookies: [{ name: 'sb-proj-auth-token', value: 'tok' }] }),
      );
      expect(res.status).toBe(200);
      const csp = res.headers.get('Content-Security-Policy-Report-Only') ?? '';
      const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
      expect(nonce).toBeTruthy();
      expect(res.headers.get('Reporting-Endpoints')).toBe(
        'csp-endpoint="/api/security/csp-report"',
      );
      expect(res.headers.get('x-middleware-request-x-nonce')).toBe(nonce);
      expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(csp);
      expect(res.headers.get('x-middleware-request-content-security-policy-report-only')).toBe(csp);
      expect(res.headers.get('Content-Security-Policy')).toBeNull();
      expect(res.cookies.get('sb-proj-auth-token')?.value).toBe('refreshed-tok');
    });

    it('omits CSP Report-Only headers on prefetch requests', async () => {
      getClaimsMock.mockResolvedValue({ data: { claims: { sub: 'user-123' } }, error: null });

      const res = await middleware(
        makeRequest('/dashboard', {
          headers: { 'next-router-prefetch': '1' },
          cookies: [{ name: 'sb-proj-auth-token', value: 'tok' }],
        }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Security-Policy-Report-Only')).toBeNull();
    });
  });

  describe('Security endpoints (/api/auth/logout & /api/security/csp-report)', () => {
    it('POST /api/auth/logout returns Clear-Site-Data header and blocks cross-site requests', async () => {
      const okRes = await authLogoutPost(
        new Request('http://localhost:3000/api/auth/logout', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin' },
        }),
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('Clear-Site-Data')).toContain('"cookies"');
      expect(okRes.headers.get('Clear-Site-Data')).not.toContain('"storage"');
      expect(okRes.headers.get('Clear-Site-Data')).toContain('"cache"');
      await expect(okRes.json()).resolves.toEqual({ ok: true });

      const crossSiteRes = await authLogoutPost(
        new Request('http://localhost:3000/api/auth/logout', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site' },
        }),
      );
      expect(crossSiteRes.status).toBe(403);
    });

    it('POST /api/security/csp-report returns 204 and strips query strings/PII before logging', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const res = await cspReportPost(
        new Request('http://localhost:3000/api/security/csp-report', {
          method: 'POST',
          headers: {
            'content-type': 'application/reports+json',
            cookie: 'secret-session=should-never-log',
            authorization: 'Bearer secret-jwt',
          },
          body: JSON.stringify([
            {
              type: 'csp-violation',
              url: 'https://app.example.com/dashboard?token=leak123',
              user_agent: 'Mozilla/5.0 SecretAgent',
              body: {
                documentURL: 'https://app.example.com/dashboard?token=leak123#frag',
                blockedURL: 'https://evil.example/evil.js?apiKey=secret',
                effectiveDirective: 'script-src-elem',
                disposition: 'report',
                sourceFile: 'https://app.example.com/main.js?v=123',
                lineNumber: 10,
                columnNumber: 5,
                sample: 'alert(1)',
              },
            },
          ]),
        }),
      );

      expect(res.status).toBe(204);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const loggedOutput = warnSpy.mock.calls[0].join(' ');
      expect(loggedOutput).toContain('https://app.example.com/dashboard');
      expect(loggedOutput).toContain('https://evil.example/evil.js');
      expect(loggedOutput).not.toContain('leak123');
      expect(loggedOutput).not.toContain('apiKey=secret');
      expect(loggedOutput).not.toContain('secret-session');
      expect(loggedOutput).not.toContain('secret-jwt');
      expect(loggedOutput).not.toContain('SecretAgent');

      const legacyRes = await cspReportPost(
        new Request('http://localhost:3000/api/security/csp-report', {
          method: 'POST',
          headers: { 'content-type': 'application/csp-report' },
          body: JSON.stringify({
            'csp-report': {
              'document-uri': 'https://app.example.com/login?redirectTo=%2F&secret=1',
              'blocked-uri': 'inline',
              'effective-directive': 'script-src',
            },
          }),
        }),
      );
      expect(legacyRes.status).toBe(204);

      const unsupportedRes = await cspReportPost(
        new Request('http://localhost:3000/api/security/csp-report', {
          method: 'POST',
          headers: { 'content-type': 'text/plain' },
          body: 'hello',
        }),
      );
      expect(unsupportedRes.status).toBe(415);

      warnSpy.mockRestore();
    });
  });
});
