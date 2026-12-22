import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextResponse } from 'next/server';

const { verifyRolesMock, resolveOcrConfigMock, recordOcrLogMock } = vi.hoisted(() => ({
  verifyRolesMock: vi.fn(),
  resolveOcrConfigMock: vi.fn(),
  recordOcrLogMock: vi.fn(),
}));

vi.mock('@/lib/api/auth-guard', () => ({
  verifyRoles: verifyRolesMock,
}));

vi.mock('@/lib/api/ocr-config.server', () => ({
  resolveOcrConfig: resolveOcrConfigMock,
}));

vi.mock('@/lib/api/ocr-logs.server', () => ({
  recordOcrLog: recordOcrLogMock,
}));

import {
  GET,
  POST,
  __resetOcrRateLimitForTests,
  buildGeminiGenerationConfig,
} from '../_handlers/purchasing/ocr-invoice';
import { GEMINI_RESPONSE_SCHEMA } from '@/lib/utils/ocr-invoice';

const validPayload = {
  mode: 'default',
  images: [{ mimeType: 'image/jpeg', data: 'a'.repeat(64) }],
  supplierNameHint: 'BERLIN',
  itemHints: ['dulux 663b'],
  customNote: 'Stabilo hijau diskon 500',
};

const validOcrJson = {
  supplier_nama: 'BERLIN',
  nomor_nota: 'B-001',
  tanggal: '2026-12-20',
  highlighted_qty_total_written: 156,
  highlight_discount_per_unit: 500,
  subtotal_bruto_nota: 6680000,
  diskon_global_mode: 'rp',
  diskon_global_value: 0,
  total_nota: 6602000,
  items: [
    {
      nama_barang: 'Dlx 663 B -3',
      raw_text: 'Dlx 663 B -3',
      page_index: 0,
      qty: 72,
      satuan_raw: 'pcs',
      harga_beli: 19500,
      is_highlighted: true,
      highlight_color: 'hijau',
      diskon_mode: 'rp',
      diskon_value: 500,
      subtotal_nota: 1404000,
      confidence: 'high',
      catatan: null,
    },
  ],
  peringatan: [],
};

function makeRequest(body: unknown) {
  return new Request('http://localhost/api/purchasing/ocr-invoice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/purchasing/ocr-invoice', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    __resetOcrRateLimitForTests();
    recordOcrLogMock.mockResolvedValue(undefined);
    verifyRolesMock.mockResolvedValue({
      user: { id: 'user-finance-1' },
      profile: { id: 'user-finance-1', roles: ['finance'], default_gudang_id: null },
      error: null,
    });
    resolveOcrConfigMock.mockResolvedValue({
      apiKey: 'AIzaTestSecretKey1234',
      apiKeySource: 'db',
      modelDefault: 'gemini-helium',
      modelDefaultSource: 'db',
      modelAccurate: 'gemini-4-carbon',
      modelAccurateSource: 'db',
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('GET returns only active model names without exposing apiKey and enforces auth', async () => {
    verifyRolesMock.mockResolvedValueOnce({
      user: null,
      profile: null,
      error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    });
    expect(
      (await GET(new Request('http://localhost/api/purchasing/ocr-invoice', { method: 'GET' })))
        .status,
    ).toBe(401);

    resolveOcrConfigMock.mockResolvedValueOnce({
      apiKey: 'AIzaSecretShouldNotLeak',
      apiKeySource: 'db',
      modelDefault: 'gemini-custom-fast',
      modelDefaultSource: 'db',
      modelAccurate: 'gemini-custom-pro',
      modelAccurateSource: 'db',
    });
    const res = await GET(
      new Request('http://localhost/api/purchasing/ocr-invoice', { method: 'GET' }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      data: {
        modelDefault: 'gemini-custom-fast',
        modelAccurate: 'gemini-custom-pro',
      },
    });
    expect(JSON.stringify(json)).not.toContain('AIzaSecretShouldNotLeak');
  });

  it('rejects unauthenticated (401) and unauthorized role (403)', async () => {
    verifyRolesMock.mockResolvedValueOnce({
      user: null,
      profile: null,
      error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    });
    expect((await POST(makeRequest(validPayload))).status).toBe(401);

    verifyRolesMock.mockResolvedValueOnce({
      user: null,
      profile: null,
      error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });
    expect((await POST(makeRequest(validPayload))).status).toBe(403);
  });

  it('returns 400 on invalid payload', async () => {
    const res = await POST(makeRequest({ mode: 'default', images: [] }));
    expect(res.status).toBe(400);
  });

  it('returns 503 when Gemini API key is not configured', async () => {
    resolveOcrConfigMock.mockResolvedValueOnce({
      apiKey: null,
      apiKeySource: 'none',
      modelDefault: 'gemini-helium',
      modelDefaultSource: 'default',
      modelAccurate: 'gemini-4-carbon',
      modelAccurateSource: 'default',
    });
    const res = await POST(makeRequest(validPayload));
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.code).toBe('OCR_NOT_CONFIGURED');
  });

  it('calls Gemini default (gemini-helium) & accurate (gemini-4-carbon) with x-goog-api-key header and GEMINI_RESPONSE_SCHEMA', async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(validOcrJson) }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    global.fetch = fetchMock as typeof fetch;

    const defaultRes = await POST(makeRequest(validPayload));
    expect(defaultRes.status).toBe(200);
    const defaultJson = await defaultRes.json();
    expect(defaultJson.meta.modelUsed).toBe('gemini-helium');
    expect(defaultJson.data.total_nota).toBe(6602000);

    const [defaultUrl, defaultInit] = fetchMock.mock.calls[0];
    expect(String(defaultUrl)).toContain('/models/gemini-helium:generateContent');
    expect(defaultInit.headers['x-goog-api-key']).toBe('AIzaTestSecretKey1234');
    const sentBody = JSON.parse(defaultInit.body);
    expect(sentBody.generationConfig.responseSchema).toEqual(GEMINI_RESPONSE_SCHEMA);
    expect(sentBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'LOW' });
    expect(sentBody.generationConfig.temperature).toBeUndefined();
    expect(sentBody.generationConfig.maxOutputTokens).toBe(16384);

    const accurateRes = await POST(makeRequest({ ...validPayload, mode: 'accurate' }));
    expect(accurateRes.status).toBe(200);
    const accurateJson = await accurateRes.json();
    expect(accurateJson.meta.modelUsed).toBe('gemini-4-carbon');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/models/gemini-4-carbon:generateContent');
    const accurateBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(accurateBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'MEDIUM' });
    expect(accurateBody.generationConfig.temperature).toBeUndefined();
  });

  it('builds safe thinkingConfig across Gemini 4, Helium, 2.5, and legacy models', () => {
    expect(buildGeminiGenerationConfig('gemini-4-neon', 'default')).toEqual({
      generationConfig: expect.objectContaining({ thinkingConfig: { thinkingLevel: 'LOW' } }),
      thinkingMeta: { thinkingLevel: 'LOW' },
    });
    expect(buildGeminiGenerationConfig('gemini-4-neon', 'accurate').generationConfig.thinkingConfig).toEqual({
      thinkingLevel: 'MEDIUM',
    });
    expect(buildGeminiGenerationConfig('gemini-2.5-flash', 'default')).toEqual({
      generationConfig: expect.objectContaining({
        temperature: 0.1,
        thinkingConfig: { thinkingBudget: 0 },
      }),
      thinkingMeta: { thinkingBudget: 0 },
    });
    expect(buildGeminiGenerationConfig('gemini-2.5-flash', 'accurate').generationConfig.thinkingConfig).toEqual({
      thinkingBudget: 1024,
    });
    const legacy = buildGeminiGenerationConfig('gemini-2.0-flash', 'default');
    expect(legacy.generationConfig.temperature).toBe(0.1);
    expect(legacy.generationConfig.thinkingConfig).toBeUndefined();
  });

  it('retries once without thinkingConfig on HTTP 400 thinking error and handles MAX_TOKENS', async () => {
    const fallbackFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: 'Unknown field thinkingLevel' } }), {
          status: 400,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(validOcrJson) }] } }],
            usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 250, thoughtsTokenCount: 40, totalTokenCount: 410 },
          }),
          { status: 200 },
        ),
      );
    global.fetch = fallbackFetch as typeof fetch;

    const okRes = await POST(makeRequest(validPayload));
    expect(okRes.status).toBe(200);
    expect(fallbackFetch).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(fallbackFetch.mock.calls[1][1].body);
    expect(secondBody.generationConfig.thinkingConfig).toBeUndefined();
    expect(recordOcrLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'success',
        meta: expect.objectContaining({
          thinkingFallback: true,
          thoughtsTokenCount: 40,
          candidatesTokenCount: 250,
          finishReason: 'STOP',
        }),
      }),
    );

    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"items":[' }] } }],
          usageMetadata: { candidatesTokenCount: 16384 },
        }),
        { status: 200 },
      ),
    ) as typeof fetch;
    const truncRes = await POST(makeRequest(validPayload));
    expect(truncRes.status).toBe(502);
    expect(recordOcrLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: 'TRUNCATED_RESPONSE',
        meta: expect.objectContaining({ finishReason: 'MAX_TOKENS' }),
      }),
    );
  });

  it('maps Gemini errors (429, 404, 401/403, timeout, invalid JSON) to non-401 HTTP statuses', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 429 })) as typeof fetch;
    expect((await POST(makeRequest(validPayload))).status).toBe(429);

    global.fetch = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 404 })) as typeof fetch;
    expect((await POST(makeRequest(validPayload))).status).toBe(404);

    // Crucial: upstream Gemini 401 MUST NOT become 401 (fetchApi redirects to /login on 401)
    global.fetch = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 })) as typeof fetch;
    expect((await POST(makeRequest(validPayload))).status).toBe(502);

    global.fetch = vi.fn().mockRejectedValueOnce(Object.assign(new Error('timeout'), { name: 'AbortError' })) as typeof fetch;
    const timeoutRes = await POST(makeRequest(validPayload));
    expect(timeoutRes.status).toBe(504);
    const timeoutJson = await timeoutRes.json();
    expect(timeoutJson.error).toContain('gemini-helium');
    expect(timeoutJson.error).not.toContain('foto lebih sedikit');
    expect(recordOcrLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'scan',
        status: 'timeout',
        httpStatus: 504,
        errorCode: 'TIMEOUT',
        modelUsed: 'gemini-helium',
      }),
    );

    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not valid json{' }] } }] }),
        { status: 200 },
      ),
    ) as typeof fetch;
    expect((await POST(makeRequest(validPayload))).status).toBe(502);
  });
});
