import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getSessionMock, refreshSessionMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  refreshSessionMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: getSessionMock,
      refreshSession: refreshSessionMock,
    },
  },
}));

import { fetchApi } from '@/lib/fetchApi';

describe('fetchApi', () => {
  const originalFetch = globalThis.fetch;
  const originalLocation = window.location;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('injects Authorization Bearer token from active Supabase session without unnecessary refresh', async () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    getSessionMock.mockResolvedValue({
      data: { session: { access_token: 'active-token-123', expires_at: futureExp } },
      error: null,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    globalThis.fetch = fetchMock;

    const res = await fetchApi('/api/templates');
    expect(res.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0];
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer active-token-123');
    expect(refreshSessionMock).not.toHaveBeenCalled();
  });

  it('refreshes near-expired session in browser and injects refreshed token', async () => {
    const nearExpiry = Math.floor(Date.now() / 1000) + 20;
    getSessionMock.mockResolvedValue({
      data: { session: { access_token: 'old-token', expires_at: nearExpiry } },
      error: null,
    });
    refreshSessionMock.mockResolvedValue({
      data: { session: { access_token: 'refreshed-token-456' } },
      error: null,
    });

    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    globalThis.fetch = fetchMock;

    await fetchApi('/api/print');
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer refreshed-token-456');
  });

  it('falls back to existing session token when refreshSession fails', async () => {
    const nearExpiry = Math.floor(Date.now() / 1000) + 10;
    getSessionMock.mockResolvedValue({
      data: { session: { access_token: 'fallback-token', expires_at: nearExpiry } },
      error: null,
    });
    refreshSessionMock.mockResolvedValue({
      data: { session: null },
      error: new Error('refresh failed'),
    });

    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    globalThis.fetch = fetchMock;

    await fetchApi('/api/print');
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer fallback-token');
  });

  it('does not overwrite an explicit Authorization header and degrades gracefully on getSession error', async () => {
    getSessionMock.mockRejectedValue(new Error('storage failure'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    globalThis.fetch = fetchMock;

    await fetchApi('/api/print', {
      headers: { Authorization: 'Bearer custom-header' },
    });
    const [, init] = fetchMock.mock.calls[0];
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer custom-header');
    warnSpy.mockRestore();
  });

  it('redirects to /login with redirectTo param on 401 response in browser', async () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    getSessionMock.mockResolvedValue({
      data: { session: { access_token: 'tok', expires_at: futureExp } },
      error: null,
    });
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 }));

    const mockLocation = {
      origin: 'http://localhost:3000',
      pathname: '/inventory/stok',
      href: 'http://localhost:3000/inventory/stok',
    };
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: mockLocation,
    });

    const res = await fetchApi('/api/users');
    expect(res.status).toBe(401);
    expect(mockLocation.href).toBe(
      'http://localhost:3000/login?redirectTo=%2Finventory%2Fstok',
    );
  });

  it('does not attach Authorization Bearer header to cross-origin or protocol-relative URLs', async () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    getSessionMock.mockResolvedValue({
      data: { session: { access_token: 'secret-token', expires_at: futureExp } },
      error: null,
    });
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(new Response('ok', { status: 200 })),
    );
    globalThis.fetch = fetchMock;

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { origin: 'http://localhost:3000', pathname: '/' },
    });

    await fetchApi('https://evil.example.com/api/data');
    await fetchApi('//evil.example.com/api/data');
    await fetchApi('http://localhost:3000/api/templates');

    expect((fetchMock.mock.calls[0][1].headers as Headers).get('Authorization')).toBeNull();
    expect((fetchMock.mock.calls[1][1].headers as Headers).get('Authorization')).toBeNull();
    expect((fetchMock.mock.calls[2][1].headers as Headers).get('Authorization')).toBe(
      'Bearer secret-token',
    );
  });
});
