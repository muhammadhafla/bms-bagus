import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient, verifyAdmin } from '@/lib/api/auth-guard';
import {
  maskApiKey,
  OCR_CONFIG_KEYS,
  resolveOcrConfig,
} from '@/lib/api/ocr-config.server';

const MODEL_NAME_RE = /^[A-Za-z0-9._-]+$/;

const updateOcrConfigSchema = z.object({
  apiKey: z
    .string()
    .trim()
    .refine((v) => v === '' || v.length >= 10, {
      message: 'API Key minimal 10 karakter (atau kosongkan untuk menghapus key di database)',
    })
    .optional(),
  modelDefault: z
    .string()
    .trim()
    .min(3, 'Nama model default tidak valid')
    .max(100)
    .regex(MODEL_NAME_RE, 'Nama model hanya boleh berisi huruf, angka, titik, underscore, atau strip')
    .optional(),
  modelAccurate: z
    .string()
    .trim()
    .min(3, 'Nama model mode teliti tidak valid')
    .max(100)
    .regex(MODEL_NAME_RE, 'Nama model hanya boleh berisi huruf, angka, titik, underscore, atau strip')
    .optional(),
});

const testOcrConfigSchema = z
  .object({
    apiKey: z.string().trim().optional(),
    modelDefault: z.string().trim().max(100).optional(),
    modelAccurate: z.string().trim().max(100).optional(),
  })
  .optional();

function buildPublicConfigResponse(config: Awaited<ReturnType<typeof resolveOcrConfig>>) {
  return {
    apiKeyConfigured: Boolean(config.apiKey),
    apiKeyMasked: maskApiKey(config.apiKey),
    apiKeySource: config.apiKeySource,
    modelDefault: config.modelDefault,
    modelDefaultSource: config.modelDefaultSource,
    modelAccurate: config.modelAccurate,
    modelAccurateSource: config.modelAccurateSource,
  };
}

export async function GET(request: Request): Promise<Response> {
  const { error: authError } = await verifyAdmin(request);
  if (authError) return authError;

  const config = await resolveOcrConfig();
  return NextResponse.json({ data: buildPublicConfigResponse(config) });
}

export async function PUT(request: Request): Promise<Response> {
  const { error: authError } = await verifyAdmin(request);
  if (authError) return authError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const parsed = updateOcrConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Konfigurasi OCR tidak valid.' },
      { status: 400 },
    );
  }

  const rows: Array<{ key: string; value: string; description: string; updated_at: string }> = [];
  const now = new Date().toISOString();

  if (parsed.data.apiKey !== undefined) {
    rows.push({
      key: OCR_CONFIG_KEYS.apiKey,
      value: parsed.data.apiKey,
      description: 'API Key Gemini AI Studio untuk fitur Scan Nota Pembelian (OCR)',
      updated_at: now,
    });
  }
  if (parsed.data.modelDefault !== undefined) {
    rows.push({
      key: OCR_CONFIG_KEYS.modelDefault,
      value: parsed.data.modelDefault,
      description: 'Model default Gemini untuk Scan Nota Pembelian (OCR)',
      updated_at: now,
    });
  }
  if (parsed.data.modelAccurate !== undefined) {
    rows.push({
      key: OCR_CONFIG_KEYS.modelAccurate,
      value: parsed.data.modelAccurate,
      description: 'Model mode teliti Gemini untuk Scan Ulang Nota Pembelian (OCR)',
      updated_at: now,
    });
  }

  if (rows.length > 0) {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from('system_config')
      .upsert(rows, { onConflict: 'key' });

    if (error) {
      console.error('[admin/ocr-config] Gagal menyimpan system_config:', error);
      return NextResponse.json(
        { error: 'Gagal menyimpan konfigurasi OCR ke database.' },
        { status: 500 },
      );
    }
  }

  const updated = await resolveOcrConfig();
  return NextResponse.json({
    data: buildPublicConfigResponse(updated),
    message: 'Pengaturan OCR berhasil disimpan.',
  });
}

export async function POST_TEST(request: Request): Promise<Response> {
  const { error: authError } = await verifyAdmin(request);
  if (authError) return authError;

  let rawBody: unknown = undefined;
  try {
    const text = await request.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const parsed = testOcrConfigSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Payload tes koneksi tidak valid.' }, { status: 400 });
  }

  const config = await resolveOcrConfig();
  const draftKey = parsed.data?.apiKey?.trim();
  const apiKeyToTest = draftKey || config.apiKey;
  const targetDefault = parsed.data?.modelDefault?.trim() || config.modelDefault;
  const targetAccurate = parsed.data?.modelAccurate?.trim() || config.modelAccurate;

  if (!apiKeyToTest) {
    return NextResponse.json(
      {
        error: 'Belum ada API Key Gemini untuk diuji. Isi API Key terlebih dahulu.',
      },
      { status: 400 },
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKeyToTest,
      },
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      const statusToReturn = res.status === 429 ? 429 : 502;
      let errMsg = `Gemini API menolak permintaan (HTTP ${res.status}).`;
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        errMsg = 'API Key Gemini tidak valid atau belum memiliki akses ke Gemini API.';
      } else if (res.status === 429) {
        errMsg = 'Kuota atau rate limit Gemini API sedang penuh (HTTP 429). Coba lagi sebentar.';
      }
      return NextResponse.json(
        {
          ok: false,
          error: errMsg,
          upstreamStatus: res.status,
        },
        { status: statusToReturn },
      );
    }

    const json = (await res.json().catch(() => ({}))) as {
      models?: Array<{ name?: string }>;
    };
    const modelNames = new Set(
      (json.models ?? [])
        .map((m) => String(m.name ?? '').replace(/^models\//, '').trim())
        .filter(Boolean),
    );

    const hasDefault = modelNames.has(targetDefault);
    const hasAccurate = modelNames.has(targetAccurate);

    return NextResponse.json({
      ok: true,
      keySource: draftKey ? 'draft' : config.apiKeySource,
      totalModels: modelNames.size,
      models: {
        default: { name: targetDefault, available: hasDefault },
        accurate: { name: targetAccurate, available: hasAccurate },
      },
      message:
        hasDefault && hasAccurate
          ? 'Koneksi berhasil dan kedua model tersedia.'
          : 'API Key valid, namun periksa ketersediaan nama model yang belum ditemukan.',
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return NextResponse.json(
        { ok: false, error: 'Tes koneksi ke Gemini API timeout (15 detik).' },
        { status: 504 },
      );
    }
    console.error('[admin/ocr-config/test] Error:', err);
    return NextResponse.json(
      { ok: false, error: 'Gagal menghubungi Gemini API.' },
      { status: 502 },
    );
  } finally {
    clearTimeout(timer);
  }
}
