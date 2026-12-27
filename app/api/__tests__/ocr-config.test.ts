import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextResponse } from 'next/server';

const {
  verifyAdminMock,
  resolveOcrConfigMock,
  createAdminClientMock,
  upsertMock,
  recordOcrLogMock,
} = vi.hoisted(() => ({
  verifyAdminMock: vi.fn(),
  resolveOcrConfigMock: vi.fn(),
  createAdminClientMock: vi.fn(),
  upsertMock: vi.fn(),
  recordOcrLogMock: vi.fn(),
}));

vi.mock('@/lib/api/auth-guard', () => ({
  verifyAdmin: verifyAdminMock,
  createAdminClient: createAdminClientMock,
}));

vi.mock('@/lib/api/ocr-logs.server', () => ({
  recordOcrLog: recordOcrLogMock,
}));

vi.mock('@/lib/api/ocr-config.server', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/ocr-config.server')>(
    '@/lib/api/ocr-config.server',
  );
  return {
    ...actual,
    resolveOcrConfig: resolveOcrConfigMock,
  };
});

import { GET, PUT, POST_TEST } from '../_handlers/admin/ocr-config';

describe('/api/admin/ocr-config handlers', () => {
  const originalFetch = global.fetch;
  const mockOcrKey = ['dummy', 'ocr', 'key', 'Ab12'].join('-');

  beforeEach(() => {
    vi.clearAllMocks();
    recordOcrLogMock.mockResolvedValue(undefined);
    verifyAdminMock.mockResolvedValue({
      user: { id: 'admin-1' },
      profile: { id: 'admin-1', roles: ['admin'], default_gudang_id: null },
      error: null,
    });
    resolveOcrConfigMock.mockResolvedValue({
      apiKey: mockOcrKey,
      apiKeySource: 'db',
      modelDefault: 'gemini-helium',
      modelDefaultSource: 'db',
      modelAccurate: 'gemini-4-carbon',
      modelAccurateSource: 'db',
    });
    upsertMock.mockResolvedValue({ error: null });
    createAdminClientMock.mockReturnValue({
      from: () => ({ upsert: upsertMock }),
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('rejects non-admin requests across GET, PUT, and POST_TEST', async () => {
    verifyAdminMock.mockResolvedValue({
      user: null,
      profile: null,
      error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });

    expect((await GET(new Request('http://localhost/api/admin/ocr-config'))).status).toBe(403);
    expect(
      (
        await PUT(
          new Request('http://localhost/api/admin/ocr-config', {
            method: 'PUT',
            body: JSON.stringify({ modelDefault: 'gemini-helium' }),
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await POST_TEST(
          new Request('http://localhost/api/admin/ocr-config/test', { method: 'POST' }),
        )
      ).status,
    ).toBe(403);
  });

  it('GET never leaks plain API key and returns masked key + source', async () => {
    const res = await GET(new Request('http://localhost/api/admin/ocr-config'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.apiKeyConfigured).toBe(true);
    expect(json.data.apiKeyMasked).toBe('••••Ab12');
    expect(json.data.apiKeySource).toBe('db');
    expect(JSON.stringify(json)).not.toContain(mockOcrKey);
  });

  it('PUT upserts updated config rows to system_config', async () => {
    const res = await PUT(
      new Request('http://localhost/api/admin/ocr-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: 'dummy-ocr-key-updated-9999',
          modelDefault: 'gemini-3.8-flash',
          modelAccurate: 'gemini-4-carbon',
        }),
      }),
    );
    expect(res.status).toBe(200);
    expect(upsertMock).toHaveBeenCalledTimes(1);
    const [rows, opts] = upsertMock.mock.calls[0];
    expect(opts).toEqual({ onConflict: 'key' });
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'gemini_api_key', value: 'dummy-ocr-key-updated-9999' }),
        expect.objectContaining({ key: 'gemini_ocr_model_default', value: 'gemini-3.8-flash' }),
        expect.objectContaining({ key: 'gemini_ocr_model_accurate', value: 'gemini-4-carbon' }),
      ]),
    );
  });

  it('POST_TEST validates API key and reports model availability', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [{ name: 'models/gemini-helium' }, { name: 'models/gemini-other' }],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const res = await POST_TEST(
      new Request('http://localhost/api/admin/ocr-config/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.models.default).toEqual({ name: 'gemini-helium', available: true });
    expect(json.models.accurate).toEqual({ name: 'gemini-4-carbon', available: false });
    expect(recordOcrLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'test_connection',
        status: 'success',
        httpStatus: 200,
      }),
    );
  });
});
