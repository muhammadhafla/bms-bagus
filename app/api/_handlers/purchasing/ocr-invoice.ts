import { NextResponse } from 'next/server';
import { verifyRoles } from '@/lib/api/auth-guard';
import { resolveOcrConfig } from '@/lib/api/ocr-config.server';
import { recordOcrLog } from '@/lib/api/ocr-logs.server';
import {
  buildOcrInvoicePrompt,
  estimateBase64DecodedBytes,
  GEMINI_RESPONSE_SCHEMA,
  ocrInvoiceResultSchema,
  ocrRequestSchema,
  type OcrMode,
} from '@/lib/utils/ocr-invoice';

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 12;
const DEFAULT_TIMEOUT_MS = 45_000;
const ACCURATE_TIMEOUT_MS = 55_000;
const MAX_OUTPUT_TOKENS = 16_384;
const SMALL_SINGLE_IMAGE_BYTES = 500_000;
const MIN_FALLBACK_REMAINING_MS = 10_000;

const requestLogByUser = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const timestamps = (requestLogByUser.get(userId) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestLogByUser.set(userId, timestamps);
    return true;
  }
  timestamps.push(now);
  requestLogByUser.set(userId, timestamps);
  return false;
}

/** Hanya untuk pengujian unit agar state rate limiter dapat di-reset. */
export function __resetOcrRateLimitForTests(): void {
  requestLogByUser.clear();
}

function extractGeminiText(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const candidates = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const parts = candidates[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const textParts = parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .filter(Boolean);
  return textParts.length > 0 ? textParts.join('\n').trim() : null;
}

function stripMarkdownCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

export interface GeminiGenerationConfigResult {
  generationConfig: Record<string, unknown>;
  thinkingMeta: {
    thinkingLevel?: string;
    thinkingBudget?: number;
  };
}

/**
 * Bangun `generationConfig` aman lintas generasi model Gemini.
 * - Gemini 4 / Helium / Hydrogen default ke thinking `HIGH`, yang mudah timeout 45s
 *   pada ekstraksi JSON terstruktur nota tulisan tangan. Turunkan ke `LOW` (default)
 *   atau `MEDIUM` (accurate) agar jauh lebih cepat namun tetap akurat.
 * - `temperature` diabaikan pada Gemini 4 sehingga hanya dikirim untuk model non-Gemini-4.
 */
export function buildGeminiGenerationConfig(
  modelUsed: string,
  mode: OcrMode,
): GeminiGenerationConfigResult {
  const normalized = modelUsed.toLowerCase();
  const isGemini4Family =
    normalized.includes('gemini-4') ||
    normalized.includes('helium') ||
    normalized.includes('hydrogen');
  const supportsThinkingLevel = isGemini4Family || normalized.includes('gemini-3');

  const generationConfig: Record<string, unknown> = {
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    responseMimeType: 'application/json',
    responseSchema: GEMINI_RESPONSE_SCHEMA,
  };

  if (!isGemini4Family) {
    generationConfig.temperature = 0.1;
  }

  if (supportsThinkingLevel) {
    const thinkingLevel = mode === 'accurate' ? 'MEDIUM' : 'LOW';
    generationConfig.thinkingConfig = { thinkingLevel };
    return { generationConfig, thinkingMeta: { thinkingLevel } };
  }

  if (normalized.includes('gemini-2.5')) {
    const thinkingBudget = mode === 'accurate' ? 1024 : 0;
    generationConfig.thinkingConfig = { thinkingBudget };
    return { generationConfig, thinkingMeta: { thinkingBudget } };
  }

  return { generationConfig, thinkingMeta: {} };
}

interface GeminiResponseMeta {
  finishReason: string | null;
  promptTokenCount: number | null;
  candidatesTokenCount: number | null;
  thoughtsTokenCount: number | null;
  totalTokenCount: number | null;
}

function extractGeminiResponseMeta(payload: unknown): GeminiResponseMeta {
  if (!payload || typeof payload !== 'object') {
    return {
      finishReason: null,
      promptTokenCount: null,
      candidatesTokenCount: null,
      thoughtsTokenCount: null,
      totalTokenCount: null,
    };
  }
  const obj = payload as {
    candidates?: Array<{ finishReason?: unknown }>;
    usageMetadata?: {
      promptTokenCount?: unknown;
      candidatesTokenCount?: unknown;
      thoughtsTokenCount?: unknown;
      totalTokenCount?: unknown;
    };
  };
  const num = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;
  const finishReason =
    typeof obj.candidates?.[0]?.finishReason === 'string'
      ? obj.candidates[0].finishReason
      : null;

  return {
    finishReason,
    promptTokenCount: num(obj.usageMetadata?.promptTokenCount),
    candidatesTokenCount: num(obj.usageMetadata?.candidatesTokenCount),
    thoughtsTokenCount: num(obj.usageMetadata?.thoughtsTokenCount),
    totalTokenCount: num(obj.usageMetadata?.totalTokenCount),
  };
}

function isThinkingConfigError(status: number, body: string): boolean {
  if (status !== 400) return false;
  return /thinking(?:_?config|_?level|_?budget)/i.test(body);
}

function buildTimeoutUserMessage(
  timeoutSec: number,
  modelUsed: string,
  imageCount: number,
  totalBytes: number,
): string {
  if (imageCount === 1 && totalBytes < SMALL_SINGLE_IMAGE_BYTES) {
    return `Waktu tunggu scan nota habis (${timeoutSec} detik) pada model ${modelUsed}. Coba ulangi atau pilih model lain di Pengaturan OCR.`;
  }
  return `Waktu tunggu scan nota habis (${timeoutSec} detik) pada model ${modelUsed}. Coba gunakan foto lebih sedikit, resolusi lebih ringan, atau pilih model lain di Pengaturan OCR.`;
}

export async function GET(request: Request): Promise<Response> {
  const { error: authError } = await verifyRoles(request, ['finance']);
  if (authError) {
    return authError;
  }

  const config = await resolveOcrConfig();
  return NextResponse.json(
    {
      data: {
        modelDefault: config.modelDefault,
        modelAccurate: config.modelAccurate,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request: Request): Promise<Response> {
  const { user, error: authError } = await verifyRoles(request, ['finance']);
  if (authError || !user) {
    return authError ?? NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (isRateLimited(user.id)) {
    return NextResponse.json(
      {
        error: 'Terlalu banyak permintaan scan nota. Mohon tunggu 1 menit sebelum mencoba lagi.',
      },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const parsedReq = ocrRequestSchema.safeParse(body);
  if (!parsedReq.success) {
    return NextResponse.json(
      { error: parsedReq.error.issues[0]?.message || 'Permintaan scan nota tidak valid.' },
      { status: 400 },
    );
  }

  const config = await resolveOcrConfig();
  if (!config.apiKey) {
    await recordOcrLog({
      userId: user.id,
      eventType: 'scan',
      status: 'error',
      mode: parsedReq.data.mode,
      modelUsed:
        parsedReq.data.mode === 'accurate' ? config.modelAccurate : config.modelDefault,
      httpStatus: 503,
      durationMs: 0,
      imageCount: parsedReq.data.images.length,
      errorCode: 'OCR_NOT_CONFIGURED',
      errorMessage: 'API Key Gemini OCR belum dikonfigurasi.',
    });
    return NextResponse.json(
      {
        error:
          'API Key Gemini OCR belum dikonfigurasi. Hubungi Administrator atau atur di halaman Pengaturan OCR.',
        code: 'OCR_NOT_CONFIGURED',
      },
      { status: 503 },
    );
  }

  const {
    mode,
    images,
    supplierNameHint,
    itemHints,
    customNote,
    previousContext,
    supplierAliases,
  } = parsedReq.data;
  const modelUsed = mode === 'accurate' ? config.modelAccurate : config.modelDefault;
  const timeoutMs = mode === 'accurate' ? ACCURATE_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
  const totalBytes = images.reduce((sum, img) => sum + estimateBase64DecodedBytes(img.data), 0);
  const { generationConfig, thinkingMeta } = buildGeminiGenerationConfig(modelUsed, mode);
  const logBase = {
    userId: user.id,
    eventType: 'scan' as const,
    mode,
    modelUsed,
    imageCount: images.length,
    totalBytes,
    meta: {
      promptHintCount: itemHints?.length ?? 0,
      promptAliasCount: supplierAliases?.length ?? 0,
      hasCustomNote: Boolean(customNote?.trim()),
      hasPreviousContext: Boolean(previousContext?.trim()),
      hasSupplierHint: Boolean(supplierNameHint?.trim()),
      ...thinkingMeta,
    },
  };

  const promptText = buildOcrInvoicePrompt({
    supplierNameHint,
    itemHints,
    customNote,
    pageCount: images.length,
    previousContext,
    supplierAliases,
  });

  const parts = [
    { text: promptText },
    ...images.map((img) => ({
      inline_data: {
        mime_type: img.mimeType,
        data: img.data,
      },
    })),
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelUsed,
    )}:generateContent`;

    const callGemini = (cfg: Record<string, unknown>) =>
      fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.apiKey!,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: cfg,
        }),
        signal: controller.signal,
        cache: 'no-store',
      });

    let res = await callGemini(generationConfig);
    let thinkingFallback = false;
    let cachedErrorBody: string | null = null;

    if (!res.ok) {
      cachedErrorBody = await res.text().catch(() => '');
      const remainingMs = timeoutMs - (Date.now() - startedAt);
      if (
        'thinkingConfig' in generationConfig &&
        isThinkingConfigError(res.status, cachedErrorBody) &&
        remainingMs > MIN_FALLBACK_REMAINING_MS
      ) {
        const fallbackConfig = { ...generationConfig };
        delete fallbackConfig.thinkingConfig;
        thinkingFallback = true;
        cachedErrorBody = null;
        res = await callGemini(fallbackConfig);
      }
    }

    const requestMeta = {
      ...logBase.meta,
      ...(thinkingFallback ? { thinkingFallback: true } : {}),
    };

    if (!res.ok) {
      const upstreamBody = cachedErrorBody ?? (await res.text().catch(() => ''));
      const durationMs = Date.now() - startedAt;
      // Penting: JANGAN pernah mengembalikan 401 untuk error upstream Gemini
      // karena fetchApi() di browser akan auto-redirect ke /login saat menerima 401!
      if (res.status === 429) {
        await recordOcrLog({
          ...logBase,
          meta: requestMeta,
          status: 'error',
          httpStatus: 429,
          upstreamStatus: res.status,
          durationMs,
          errorCode: 'RATE_LIMITED',
          errorMessage: upstreamBody || 'Kuota atau batas permintaan Gemini API tercapai (429).',
        });
        return NextResponse.json(
          {
            error: 'Kuota atau batas permintaan Gemini API tercapai (429). Coba lagi beberapa saat.',
          },
          { status: 429 },
        );
      }
      if (res.status === 404) {
        await recordOcrLog({
          ...logBase,
          meta: requestMeta,
          status: 'error',
          httpStatus: 404,
          upstreamStatus: res.status,
          durationMs,
          errorCode: 'UPSTREAM_NOT_FOUND',
          errorMessage: `Model Gemini "${modelUsed}" tidak ditemukan (404).`,
        });
        return NextResponse.json(
          {
            error: `Model Gemini "${modelUsed}" tidak ditemukan (404). Periksa nama model di Pengaturan OCR.`,
          },
          { status: 404 },
        );
      }
      if (res.status === 401 || res.status === 403) {
        await recordOcrLog({
          ...logBase,
          meta: requestMeta,
          status: 'error',
          httpStatus: 502,
          upstreamStatus: res.status,
          durationMs,
          errorCode: 'UPSTREAM_AUTH',
          errorMessage: upstreamBody || 'API Key Gemini ditolak oleh server Google (401/403).',
        });
        return NextResponse.json(
          {
            error:
              'API Key Gemini ditolak oleh server Google (401/403). Periksa API Key di Pengaturan OCR.',
          },
          { status: 502 },
        );
      }
      if (res.status === 504) {
        await recordOcrLog({
          ...logBase,
          meta: requestMeta,
          status: 'timeout',
          httpStatus: 504,
          upstreamStatus: res.status,
          durationMs,
          errorCode: 'UPSTREAM_TIMEOUT',
          errorMessage: upstreamBody || 'Server Gemini timeout saat memproses nota (HTTP 504).',
        });
        return NextResponse.json(
          {
            error: 'Server Gemini timeout saat memproses nota. Coba kurangi jumlah foto atau ulangi.',
          },
          { status: 504 },
        );
      }
      await recordOcrLog({
        ...logBase,
        meta: requestMeta,
        status: 'error',
        httpStatus: 502,
        upstreamStatus: res.status,
        durationMs,
        errorCode: 'UPSTREAM_ERROR',
        errorMessage: upstreamBody || `Gemini API mengembalikan HTTP ${res.status}.`,
      });
      return NextResponse.json(
        {
          error: `Gagal memproses foto nota di Gemini API (HTTP ${res.status}).`,
        },
        { status: 502 },
      );
    }

    const geminiJson = (await res.json()) as unknown;
    const responseMeta = extractGeminiResponseMeta(geminiJson);
    const enrichedMeta = {
      ...requestMeta,
      ...(responseMeta.finishReason ? { finishReason: responseMeta.finishReason } : {}),
      ...(responseMeta.promptTokenCount != null
        ? { promptTokenCount: responseMeta.promptTokenCount }
        : {}),
      ...(responseMeta.candidatesTokenCount != null
        ? { candidatesTokenCount: responseMeta.candidatesTokenCount }
        : {}),
      ...(responseMeta.thoughtsTokenCount != null
        ? { thoughtsTokenCount: responseMeta.thoughtsTokenCount }
        : {}),
      ...(responseMeta.totalTokenCount != null
        ? { totalTokenCount: responseMeta.totalTokenCount }
        : {}),
    };

    if (responseMeta.finishReason === 'MAX_TOKENS') {
      await recordOcrLog({
        ...logBase,
        meta: enrichedMeta,
        status: 'error',
        httpStatus: 502,
        upstreamStatus: res.status,
        durationMs: Date.now() - startedAt,
        errorCode: 'TRUNCATED_RESPONSE',
        errorMessage: 'Hasil pembacaan nota terpotong karena melebihi batas token output (MAX_TOKENS).',
      });
      return NextResponse.json(
        {
          error:
            'Hasil pembacaan nota terlalu panjang dan terpotong (MAX_TOKENS). Coba scan per halaman atau gunakan mode Standar.',
        },
        { status: 502 },
      );
    }

    const rawText = extractGeminiText(geminiJson);
    if (!rawText) {
      await recordOcrLog({
        ...logBase,
        meta: enrichedMeta,
        status: 'error',
        httpStatus: 502,
        upstreamStatus: res.status,
        durationMs: Date.now() - startedAt,
        errorCode: 'EMPTY_RESPONSE',
        errorMessage: 'Gemini tidak mengembalikan teks hasil pembacaan nota.',
      });
      return NextResponse.json(
        {
          error: 'Gemini tidak mengembalikan hasil pembacaan nota. Pastikan foto jelas dan tidak terpotong.',
        },
        { status: 502 },
      );
    }

    let extractedObj: unknown;
    try {
      extractedObj = JSON.parse(stripMarkdownCodeFence(rawText));
    } catch {
      await recordOcrLog({
        ...logBase,
        meta: enrichedMeta,
        status: 'error',
        httpStatus: 502,
        upstreamStatus: res.status,
        durationMs: Date.now() - startedAt,
        errorCode: 'INVALID_JSON',
        errorMessage: 'Format hasil pembacaan OCR rusak (bukan JSON valid).',
      });
      return NextResponse.json(
        {
          error: 'Format hasil pembacaan OCR rusak (bukan JSON valid). Silakan scan ulang.',
        },
        { status: 502 },
      );
    }

    const validated = ocrInvoiceResultSchema.safeParse(extractedObj);
    if (!validated.success) {
      await recordOcrLog({
        ...logBase,
        meta: enrichedMeta,
        status: 'error',
        httpStatus: 502,
        upstreamStatus: res.status,
        durationMs: Date.now() - startedAt,
        errorCode: 'SCHEMA_MISMATCH',
        errorMessage:
          validated.error.issues[0]?.message ||
          'Struktur hasil pembacaan OCR tidak sesuai format.',
      });
      return NextResponse.json(
        {
          error: 'Struktur hasil pembacaan OCR tidak sesuai format yang diharapkan. Silakan scan ulang.',
        },
        { status: 502 },
      );
    }

    const durationMs = Date.now() - startedAt;
    await recordOcrLog({
      ...logBase,
      meta: enrichedMeta,
      status: 'success',
      httpStatus: 200,
      upstreamStatus: res.status,
      durationMs,
      itemCount: validated.data.items.length,
    });

    return NextResponse.json({
      data: validated.data,
      meta: {
        modelUsed,
        mode,
        durationMs,
      },
    });
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    if (err instanceof Error && err.name === 'AbortError') {
      const timeoutSec = Math.round(timeoutMs / 1000);
      await recordOcrLog({
        ...logBase,
        status: 'timeout',
        httpStatus: 504,
        durationMs,
        errorCode: 'TIMEOUT',
        errorMessage: `Waktu tunggu scan nota habis (${timeoutSec} detik) pada model ${modelUsed}.`,
      });
      return NextResponse.json(
        {
          error: buildTimeoutUserMessage(timeoutSec, modelUsed, images.length, totalBytes),
        },
        { status: 504 },
      );
    }
    await recordOcrLog({
      ...logBase,
      status: 'error',
      httpStatus: 502,
      durationMs,
      errorCode: 'NETWORK_ERROR',
      errorMessage: err instanceof Error ? err.message : 'Gagal menghubungi layanan OCR Gemini.',
    });
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat menghubungi layanan OCR Gemini.' },
      { status: 502 },
    );
  } finally {
    clearTimeout(timer);
  }
}
