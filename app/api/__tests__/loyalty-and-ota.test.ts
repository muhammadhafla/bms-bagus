import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextResponse } from 'next/server';
import { generateKeyPairSync } from 'node:crypto';

const { verifyAdminMock, verifyRolesMock, createAdminClientMock } = vi.hoisted(() => ({
  verifyAdminMock: vi.fn(),
  verifyRolesMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}));

vi.mock('@/lib/api/auth-guard', () => ({
  verifyAdmin: verifyAdminMock,
  verifyRoles: verifyRolesMock,
  createAdminClient: createAdminClientMock,
}));

import { POST as broadcastPost } from '../_handlers/loyalty/broadcast';
import { GET as otaGet } from '../_handlers/pos/ota';

describe('API /api/loyalty/broadcast & /api/pos/ota', () => {
  const origEnv = { ...process.env };
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GITHUB_UPDATE_TOKEN = 'ghp-test-token';
    verifyAdminMock.mockResolvedValue({
      user: { id: 'admin-1' },
      profile: { id: 'admin-1', roles: ['admin'], default_gudang_id: null },
      error: null,
    });
    verifyRolesMock.mockResolvedValue({
      user: { id: 'kasir-1' },
      profile: { id: 'kasir-1', roles: ['kasir'], default_gudang_id: 'g-1' },
      error: null,
    });
  });

  afterEach(() => {
    process.env = { ...origEnv };
    globalThis.fetch = origFetch;
  });

  describe('POST /api/loyalty/broadcast', () => {
    it('propagates non-admin 403', async () => {
      verifyAdminMock.mockResolvedValue({
        user: null,
        profile: null,
        error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
      });

      const res = await broadcastPost(
        new Request('http://localhost/api/loyalty/broadcast', {
          method: 'POST',
          body: JSON.stringify({ title: 'Promo', message: 'Diskon 50%' }),
        }),
      );
      expect(res.status).toBe(403);
    });

    it('blocks unsafe promoUrl open-redirect or javascript: protocol schemes', async () => {
      const resProtocolRelative = await broadcastPost(
        new Request('http://localhost/api/loyalty/broadcast', {
          method: 'POST',
          body: JSON.stringify({
            title: 'Promo',
            message: 'Hai',
            promoUrl: '//evil.example.com/phish',
          }),
        }),
      );
      expect(resProtocolRelative.status).toBe(400);

      const resJavascript = await broadcastPost(
        new Request('http://localhost/api/loyalty/broadcast', {
          method: 'POST',
          body: JSON.stringify({
            title: 'Promo',
            message: 'Hai',
            promoUrl: 'javascript:alert(1)',
          }),
        }),
      );
      expect(resJavascript.status).toBe(400);
    });

    it('rejects non-UUID non-"all" tierId with 400', async () => {
      const res = await broadcastPost(
        new Request('http://localhost/api/loyalty/broadcast', {
          method: 'POST',
          body: JSON.stringify({
            title: 'Promo',
            message: 'Hai',
            tierId: 'vip-invalid',
          }),
        }),
      );
      expect(res.status).toBe(400);
    });

    it('returns sentCount 0 when no target member FCM tokens exist', async () => {
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      });

      const res = await broadcastPost(
        new Request('http://localhost/api/loyalty/broadcast', {
          method: 'POST',
          body: JSON.stringify({ title: 'Promo', message: 'Semua member' }),
        }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ success: true, sentCount: 0, failedCount: 0 });
    });

    it('deduplicates FCM tokens, signs Google OAuth JWT, and aggregates sent/failed counts', async () => {
      const { privateKey } = generateKeyPairSync('rsa', {
        modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      });
      process.env.FIREBASE_PROJECT_ID = 'demo-project';
      process.env.FIREBASE_CLIENT_EMAIL = 'fcm@demo-project.iam.gserviceaccount.com';
      process.env.FIREBASE_PRIVATE_KEY = privateKey.replace(/\n/g, '\\n');

      const eqMock = vi.fn().mockResolvedValue({
        data: [
          { fcm_token: 'tok-1', member_id: 'm1' },
          { fcm_token: 'tok-1', member_id: 'm1' },
          { fcm_token: 'tok-2', member_id: 'm2' },
        ],
        error: null,
      });
      const deleteInMock = vi.fn().mockResolvedValue({ error: null });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({ eq: eqMock }),
          delete: () => ({ in: deleteInMock }),
        }),
      });

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: 'oauth-tok' }), { status: 200 }),
        )
        .mockResolvedValueOnce(new Response(JSON.stringify({ name: 'msg-1' }), { status: 200 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: { message: 'UNREGISTERED' } }), { status: 404 }),
        );
      globalThis.fetch = fetchMock;

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const res = await broadcastPost(
        new Request('http://localhost/api/loyalty/broadcast', {
          method: 'POST',
          body: JSON.stringify({
            title: 'Promo VIP',
            message: 'Diskon 30%',
            tierId: '123e4567-e89b-42d3-a456-426614174000',
            promoUrl: '/promo/vip',
          }),
        }),
      );
      warnSpy.mockRestore();

      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        success: true,
        sentCount: 1,
        failedCount: 1,
        totalTargets: 2,
      });
      expect(deleteInMock).toHaveBeenCalledWith('fcm_token', ['tok-2']);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });

  describe('GET /api/pos/ota', () => {
    it('propagates 401/403 from verifyRoles', async () => {
      verifyRolesMock.mockResolvedValue({
        user: null,
        profile: null,
        error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      });

      const res = await otaGet(new Request('http://localhost/api/pos/ota'));
      expect(res.status).toBe(401);
    });

    it('rejects path-traversal query parameters like ".." with 400', async () => {
      const res = await otaGet(
        new Request('http://localhost/api/pos/ota?asset=..%2Fsecret.exe'),
      );
      expect(res.status).toBe(400);

      const resTag = await otaGet(
        new Request('http://localhost/api/pos/ota?tag=../v1.0.0'),
      );
      expect(resTag.status).toBe(400);
    });

    it('returns 503 when no GitHub OTA token is configured in env or system_config', async () => {
      delete process.env.GITHUB_UPDATE_TOKEN;
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
          }),
        }),
      });

      const res = await otaGet(new Request('http://localhost/api/pos/ota'));
      expect(res.status).toBe(503);
    });

    it('rewrites Windows Velopack feed and Linux release downloadUrl to /api/pos/ota proxy', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              tag_name: 'v1.4.2',
              body: 'Release notes',
              assets: [
                { id: 10, name: 'releases.win.json', size: 100 },
                { id: 11, name: 'BMSPOS-1.4.2-full.nupkg', size: 5000 },
                { id: 12, name: 'BMSPOS.AppImage', size: 6000 },
                { id: 13, name: 'BMSPOS.Linux', size: 4000 },
              ],
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              Assets: [
                {
                  PackageId: 'BMSPOS',
                  Version: '1.4.2',
                  Type: 'Full',
                  FileName: 'BMSPOS-1.4.2-full.nupkg',
                  SHA256: 'abc',
                  Size: 5000,
                },
              ],
            }),
            { status: 200 },
          ),
        );
      globalThis.fetch = fetchMock;

      const winRes = await otaGet(new Request('http://localhost/api/pos/ota?platform=win-x64'));
      expect(winRes.status).toBe(200);
      const winJson = await winRes.json();
      expect(winJson.version).toBe('1.4.2');
      expect(winJson.downloadUrl).toContain('/api/pos/ota?platform=win-x64&tag=v1.4.2&asset=BMSPOS-1.4.2-full.nupkg');

      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            tag_name: 'v1.4.2',
            assets: [
              { id: 12, name: 'BMSPOS.AppImage', size: 6000 },
              { id: 13, name: 'BMSPOS.Linux', size: 4000 },
            ],
          }),
          { status: 200 },
        ),
      );
      const linuxRes = await otaGet(new Request('http://localhost/api/pos/ota?platform=linux-x64'));
      expect(linuxRes.status).toBe(200);
      const linuxJson = await linuxRes.json();
      expect(linuxJson.assets[0].fileName).toBe('BMSPOS.Linux');
      expect(linuxJson.downloadUrl).toContain('asset=BMSPOS.Linux');
    });

    it('streams requested asset or returns 404 when asset is missing in release', async () => {
      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            tag_name: 'v1.4.2',
            assets: [{ id: 101, name: 'BMSPOS.Linux', size: 4, content_type: 'application/octet-stream' }],
          }),
          { status: 200 },
        ),
      );
      const missingRes = await otaGet(
        new Request('http://localhost/api/pos/ota?tag=v1.4.2&asset=nonexistent.bin'),
      );
      expect(missingRes.status).toBe(404);

      globalThis.fetch = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              tag_name: 'v1.4.2',
              assets: [{ id: 101, name: 'BMSPOS.Linux', size: 4, content_type: 'application/octet-stream' }],
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(new Response('BIN!', { status: 200 }));

      const okRes = await otaGet(
        new Request('http://localhost/api/pos/ota?tag=v1.4.2&asset=BMSPOS.Linux'),
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('Content-Disposition')).toContain('BMSPOS.Linux');
      expect(await okRes.text()).toBe('BIN!');
    });
  });
});
